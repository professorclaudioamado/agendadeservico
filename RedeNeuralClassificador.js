/**
 * Entidade: AprendizadoMaquina
 * Componente: RedeNeuralClassificador — Classificador por Rede Neural.
 *
 * Responsabilidade:
 * Treinar uma rede neural multicamadas para classificação binária, selecionar
 * os melhores pesos pela perda de validação e calcular métricas de avaliação.
 * Recebe vetores numéricos previamente preparados e não acessa planilhas.
 *
 * Dependências: Math e JavaScript padrão (compatível com Apps Script V8).
 */
var RedeNeuralClassificador = (function() {
  var CONFIG_PADRAO = {
    neuronios: 8,
    epocas: 500,
    taxaAprendizado: 0.03,
    paciencia: 60,
    limiar: 0.5,
    semente: 2026
  };

  /** Cria um gerador pseudoaleatório determinístico para testes reproduzíveis. */
  function criarGerador_(semente) {
    var estado = Number(semente) >>> 0;
    return function() {
      estado = (1664525 * estado + 1013904223) >>> 0;
      return estado / 4294967296;
    };
  }

  /** Inicializa pesos com valores pequenos pelo método de Xavier/Glorot. */
  function criarMatriz_(linhas, colunas, aleatorio) {
    var limite = Math.sqrt(6 / (linhas + colunas));
    var matriz = [];
    for (var i = 0; i < linhas; i++) {
      var linha = [];
      for (var j = 0; j < colunas; j++) {
        linha.push((aleatorio() * 2 - 1) * limite);
      }
      matriz.push(linha);
    }
    return matriz;
  }

  /** Calcula a sigmoide de forma estável inclusive para valores extremos. */
  function sigmoide_(valor) {
    if (valor >= 0) return 1 / (1 + Math.exp(-valor));
    var exponencial = Math.exp(valor);
    return exponencial / (1 + exponencial);
  }

  /** Valida e completa os parâmetros do treinamento. */
  function normalizarConfiguracao_(config) {
    config = config || {};
    var normalizada = {
      neuronios: config.neuronios == null ? CONFIG_PADRAO.neuronios : Number(config.neuronios),
      epocas: config.epocas == null ? CONFIG_PADRAO.epocas : Number(config.epocas),
      taxaAprendizado: config.taxaAprendizado == null
        ? CONFIG_PADRAO.taxaAprendizado : Number(config.taxaAprendizado),
      paciencia: config.paciencia == null ? CONFIG_PADRAO.paciencia : Number(config.paciencia),
      limiar: config.limiar == null ? CONFIG_PADRAO.limiar : Number(config.limiar),
      semente: config.semente == null ? CONFIG_PADRAO.semente : Number(config.semente)
    };

    if (!Number.isInteger(normalizada.neuronios) || normalizada.neuronios < 1 || normalizada.neuronios > 128) {
      throw new Error("A quantidade de neurônios deve ser um inteiro entre 1 e 128.");
    }
    if (!Number.isInteger(normalizada.epocas) || normalizada.epocas < 1 || normalizada.epocas > 20000) {
      throw new Error("A quantidade de épocas deve ser um inteiro entre 1 e 20000.");
    }
    if (!isFinite(normalizada.taxaAprendizado) || normalizada.taxaAprendizado <= 0 || normalizada.taxaAprendizado > 1) {
      throw new Error("A taxa de aprendizado deve ser maior que 0 e no máximo 1.");
    }
    if (!Number.isInteger(normalizada.paciencia) || normalizada.paciencia < 1 || normalizada.paciencia > 2000) {
      throw new Error("A paciência deve ser um inteiro entre 1 e 2000.");
    }
    if (!isFinite(normalizada.limiar) || normalizada.limiar <= 0 || normalizada.limiar >= 1) {
      throw new Error("O limiar deve ser maior que 0 e menor que 1.");
    }
    if (!isFinite(normalizada.semente)) throw new Error("A semente aleatória deve ser um número finito.");
    return normalizada;
  }

  /** Verifica dimensões, valores finitos e rótulos binários dos exemplos. */
  function validarDados_(entradas, rotulos, nomeConjunto, dimensaoEsperada) {
    if (!Array.isArray(entradas) || !entradas.length || !Array.isArray(rotulos) ||
        entradas.length !== rotulos.length) {
      throw new Error("O conjunto " + nomeConjunto + " deve possuir entradas e rótulos em quantidades iguais e não vazias.");
    }
    var dimensao = dimensaoEsperada || (Array.isArray(entradas[0]) ? entradas[0].length : 0);
    if (!Number.isInteger(dimensao) || dimensao < 1) {
      throw new Error("Cada entrada deve conter ao menos uma característica numérica.");
    }
    var classes = {};
    entradas.forEach(function(entrada, indice) {
      if (!Array.isArray(entrada) || entrada.length !== dimensao ||
          entrada.some(function(valor) { return typeof valor !== "number" || !isFinite(valor); })) {
        throw new Error("Entrada inválida no conjunto " + nomeConjunto + " (índice " + indice + ").");
      }
      if (rotulos[indice] !== 0 && rotulos[indice] !== 1) {
        throw new Error("Os rótulos devem ser exclusivamente 0 ou 1.");
      }
      classes[rotulos[indice]] = true;
    });
    return { dimensao: dimensao, classes: classes };
  }

  /** Propaga uma entrada pela camada oculta e pela saída sigmoide. */
  function propagar_(modelo, entrada) {
    var ocultas = [];
    for (var h = 0; h < modelo.neuronios; h++) {
      var soma = modelo.viesesOcultos[h];
      for (var i = 0; i < modelo.entradas; i++) {
        soma += modelo.pesosEntrada[h][i] * entrada[i];
      }
      ocultas.push(Math.tanh(soma));
    }
    var somaSaida = modelo.viesSaida;
    for (var j = 0; j < ocultas.length; j++) {
      somaSaida += modelo.pesosSaida[j] * ocultas[j];
    }
    return { ocultas: ocultas, escore: sigmoide_(somaSaida) };
  }

  /** Calcula a entropia cruzada binária média do conjunto informado. */
  function calcularPerda_(modelo, entradas, rotulos) {
    var perda = 0;
    for (var i = 0; i < entradas.length; i++) {
      var escore = Math.min(1 - 1e-12, Math.max(1e-12, propagar_(modelo, entradas[i]).escore));
      perda -= rotulos[i] * Math.log(escore) + (1 - rotulos[i]) * Math.log(1 - escore);
    }
    return perda / entradas.length;
  }

  /** Copia somente os parâmetros treináveis para preservar o melhor estado. */
  function copiarPesos_(modelo) {
    return {
      algoritmo: modelo.algoritmo,
      versao: modelo.versao,
      entradas: modelo.entradas,
      neuronios: modelo.neuronios,
      pesosEntrada: JSON.parse(JSON.stringify(modelo.pesosEntrada)),
      viesesOcultos: modelo.viesesOcultos.slice(),
      pesosSaida: modelo.pesosSaida.slice(),
      viesSaida: modelo.viesSaida
    };
  }

  /**
   * Treina a rede neural e seleciona os pesos com menor perda de validação.
   *
   * @param {number[][]} entradasTreino Vetores numéricos de treinamento.
   * @param {number[]} rotulosTreino Classes reais: 0 ou 1.
   * @param {number[][]} entradasValidacao Vetores separados para validação.
   * @param {number[]} rotulosValidacao Classes reais da validação.
   * @param {Object} config Parâmetros opcionais da rede neural.
   * @return {Object} Modelo treinado, configuração e histórico de treinamento.
   * @throws {Error} Quando os dados ou parâmetros não são válidos.
   */
  function treinar(entradasTreino, rotulosTreino, entradasValidacao, rotulosValidacao, config) {
    var parametros = normalizarConfiguracao_(config);
    var treino = validarDados_(entradasTreino, rotulosTreino, "treinamento");
    validarDados_(entradasValidacao, rotulosValidacao, "validação", treino.dimensao);
    if (!treino.classes[0] || !treino.classes[1]) {
      throw new Error("O conjunto de treinamento deve conter as duas classes (0 e 1).");
    }

    var aleatorio = criarGerador_(parametros.semente);
    var modelo = {
      algoritmo: "REDE_NEURAL",
      versao: 1,
      entradas: treino.dimensao,
      neuronios: parametros.neuronios,
      pesosEntrada: criarMatriz_(parametros.neuronios, treino.dimensao, aleatorio),
      viesesOcultos: Array(parametros.neuronios).fill(0),
      pesosSaida: criarMatriz_(1, parametros.neuronios, aleatorio)[0],
      viesSaida: 0,
      limiar: parametros.limiar
    };

    var melhorModelo = copiarPesos_(modelo);
    var melhorPerda = Infinity;
    var melhorEpoca = 0;
    var epocasSemMelhora = 0;
    var historico = [];

    for (var epoca = 1; epoca <= parametros.epocas; epoca++) {
      var indices = entradasTreino.map(function(_, indice) { return indice; });
      for (var p = indices.length - 1; p > 0; p--) {
        var q = Math.floor(aleatorio() * (p + 1));
        var temporario = indices[p];
        indices[p] = indices[q];
        indices[q] = temporario;
      }

      indices.forEach(function(indice) {
        var entrada = entradasTreino[indice];
        var alvo = rotulosTreino[indice];
        var resultado = propagar_(modelo, entrada);
        var gradienteSaida = resultado.escore - alvo;

        for (var h = 0; h < parametros.neuronios; h++) {
          var pesoSaidaAntigo = modelo.pesosSaida[h];
          var gradienteOculto = gradienteSaida * pesoSaidaAntigo *
            (1 - resultado.ocultas[h] * resultado.ocultas[h]);
          modelo.pesosSaida[h] -= parametros.taxaAprendizado * gradienteSaida * resultado.ocultas[h];
          modelo.viesesOcultos[h] -= parametros.taxaAprendizado * gradienteOculto;
          for (var x = 0; x < modelo.entradas; x++) {
            modelo.pesosEntrada[h][x] -= parametros.taxaAprendizado * gradienteOculto * entrada[x];
          }
        }
        modelo.viesSaida -= parametros.taxaAprendizado * gradienteSaida;
      });

      var perdaValidacao = calcularPerda_(modelo, entradasValidacao, rotulosValidacao);
      if (!isFinite(perdaValidacao)) throw new Error("A rede neural produziu perda numérica inválida.");
      if (perdaValidacao < melhorPerda - 1e-10) {
        melhorPerda = perdaValidacao;
        melhorEpoca = epoca;
        melhorModelo = copiarPesos_(modelo);
        epocasSemMelhora = 0;
      } else {
        epocasSemMelhora++;
      }
      if (epoca === 1 || epoca % 25 === 0) {
        historico.push({ epoca: epoca, perdaValidacao: perdaValidacao });
      }
      if (epocasSemMelhora >= parametros.paciencia) break;
    }

    modelo = melhorModelo;
    modelo.limiar = parametros.limiar;
    modelo.configuracao = parametros;
    modelo.treinamento = {
      epocasExecutadas: Math.min(epoca, parametros.epocas),
      melhorEpoca: melhorEpoca,
      perdaValidacao: melhorPerda,
      historico: historico
    };
    return modelo;
  }

  /**
   * Calcula o escore e a classe prevista para um vetor numérico.
   *
   * @param {Object} modelo Modelo produzido por treinar().
   * @param {number[]} entrada Características na mesma ordem do treinamento.
   * @return {Object} Escore entre 0 e 1, percentual e classe prevista.
   */
  function prever(modelo, entrada) {
    if (!modelo || modelo.algoritmo !== "REDE_NEURAL" || !Array.isArray(entrada) ||
        entrada.length !== modelo.entradas || entrada.some(function(valor) { return typeof valor !== "number" || !isFinite(valor); })) {
      throw new Error("Modelo ou entrada incompatível com a rede neural treinada.");
    }
    var escore = propagar_(modelo, entrada).escore;
    return {
      escore: escore,
      riscoPercentual: Math.round(escore * 100),
      classe: escore >= modelo.limiar ? "RISCO_ELEVADO" : "RISCO_MENOR"
    };
  }

  /**
   * Avalia previsões usando matriz de confusão e métricas binárias.
   *
   * @param {Object} modelo Modelo previamente treinado.
   * @param {number[][]} entradas Vetores do conjunto de teste.
   * @param {number[]} rotulos Classes reais do conjunto de teste.
   * @return {Object} Quantidade, acurácia, precisão, recall, F1 e matriz.
   */
  function avaliar(modelo, entradas, rotulos) {
    validarDados_(entradas, rotulos, "avaliação", modelo && modelo.entradas);
    var vp = 0, fp = 0, vn = 0, fn = 0;
    entradas.forEach(function(entrada, indice) {
      var positivo = prever(modelo, entrada).escore >= modelo.limiar;
      if (positivo && rotulos[indice] === 1) vp++;
      else if (positivo) fp++;
      else if (rotulos[indice] === 0) vn++;
      else fn++;
    });
    var precisao = vp + fp ? vp / (vp + fp) : 0;
    var recall = vp + fn ? vp / (vp + fn) : 0;
    return {
      quantidade: entradas.length,
      acuracia: (vp + vn) / entradas.length,
      precisao: precisao,
      recall: recall,
      f1: precisao + recall ? 2 * precisao * recall / (precisao + recall) : 0,
      verdadeirosPositivos: vp,
      falsosPositivos: fp,
      verdadeirosNegativos: vn,
      falsosNegativos: fn
    };
  }

  return {
    normalizarConfiguracao: normalizarConfiguracao_,
    treinar: treinar,
    prever: prever,
    avaliar: avaliar
  };
})();
