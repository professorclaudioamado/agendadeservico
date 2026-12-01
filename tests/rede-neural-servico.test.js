/**
 * Entidade: AprendizadoMaquina
 * Responsabilidade: validar a integração da Rede Neural ao serviço de faltas.
 *
 * Usa registros sintéticos isolados; não lê nem altera Google Sheets.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const raiz = path.resolve(__dirname, "..");

function carregar(contexto, arquivo) {
  vm.runInNewContext(
    fs.readFileSync(path.join(raiz, arquivo), "utf8"),
    contexto,
    { filename: arquivo }
  );
}

function dataFormatada(data) {
  return [
    String(data.getDate()).padStart(2, "0"),
    String(data.getMonth() + 1).padStart(2, "0"),
    data.getFullYear()
  ].join("/");
}

function criarHistorico() {
  const registros = [];
  const inicio = new Date(2025, 0, 1, 12);
  for (let i = 0; i < 120; i++) {
    const data = new Date(inicio);
    data.setDate(inicio.getDate() + i);
    const faltou = i % 2 === 0;
    const cadastro = new Date(data);
    cadastro.setDate(data.getDate() - (faltou ? 2 : 14));
    registros.push({
      codigo: i + 1,
      data: dataFormatada(data),
      dataCadastro: dataFormatada(cadastro),
      hora: faltou ? "19:00" : "09:00",
      codigoFuncionario: "F1",
      codigoServico: faltou ? "S_NOTURNO" : "S_DIURNO",
      codigoCliente: "C" + (i % 8),
      status: faltou ? "FALTOU" : "CONCLUÍDO"
    });
  }
  return registros;
}

test("serviço treina, avalia, persiste e prevê com Rede Neural sem misturar algoritmos", () => {
  const registros = criarHistorico();
  let modeloSalvo = null;
  let experimentoSalvo = null;
  const configuracao = {
    modelo: "REDE_NEURAL",
    neuronios: 4,
    epocas: 120,
    taxaAprendizado: 0.03,
    paciencia: 25,
    limiar: 0.5,
    semente: 42,
    features: ["antecedenciaDias", "hora", "diaSemana", "servico"]
  };
  const contexto = {
    Date, JSON, Math, Number, String, Array, Object, isFinite, Infinity,
    Utilities: { getUuid: () => "TESTE-REDE-NEURAL" },
    AprendizadoMaquinaRepository: {
      obterConfiguracao: algoritmo => algoritmo === "REDE_NEURAL" ? configuracao : null,
      salvarConfiguracao: () => true,
      salvarExperimento: item => { experimentoSalvo = item; return "EXP-REDE-TESTE"; },
      salvarModelo: modelo => { modeloSalvo = modelo; return true; },
      obterModelo: algoritmo => algoritmo === "REDE_NEURAL" ? modeloSalvo : null,
      listarExperimentos: () => []
    },
    AgendamentoRepository: { listarDadosAprendizado: () => registros }
  };

  carregar(contexto, "AprendizadoMaquinaRules.js");
  carregar(contexto, "AprendizadoMaquinaValidator.js");
  carregar(contexto, "RedeNeuralClassificador.js");
  carregar(contexto, "AprendizadoMaquinaService.js");

  const resultado = contexto.AprendizadoMaquinaService.treinarAvaliarAlgoritmo("REDE_NEURAL");

  assert.equal(resultado.sucesso, true);
  assert.equal(resultado.algoritmo, "REDE_NEURAL");
  assert.equal(resultado.divisao.treino, 72);
  assert.equal(resultado.divisao.validacao, 24);
  assert.equal(resultado.divisao.teste, 24);
  assert.equal(modeloSalvo.algoritmo, "REDE_NEURAL");
  assert.ok(modeloSalvo.preprocessamento.esquema.length === 4);
  assert.equal(experimentoSalvo.modelo, "REDE_NEURAL");
  assert.equal(resultado.metricas.quantidade, 24);

  const amanha = new Date();
  amanha.setDate(amanha.getDate() + 1);
  const previsoes = contexto.AprendizadoMaquinaService.preverAgendamentos([{
    codigo: "FUTURO-1",
    data: dataFormatada(amanha),
    dataCadastro: dataFormatada(new Date(amanha.getTime() - 2 * 86400000)),
    hora: "19:00",
    codigoFuncionario: "F1",
    codigoServico: "S_NOTURNO",
    codigoCliente: "C2",
    status: "AGENDADO"
  }], "REDE_NEURAL");

  if (resultado.aprovado) {
    assert.ok(previsoes["FUTURO-1"]);
    assert.ok(previsoes["FUTURO-1"].riscoPercentual >= 0);
    assert.ok(previsoes["FUTURO-1"].riscoPercentual <= 100);
  } else {
    assert.deepEqual(JSON.parse(JSON.stringify(previsoes)), {});
  }
});

test("validador aceita e rejeita corretamente parâmetros da Rede Neural", () => {
  const contexto = {};
  carregar(contexto, "AprendizadoMaquinaValidator.js");
  const base = {
    modelo: "REDE_NEURAL",
    neuronios: 8,
    epocas: 500,
    taxaAprendizado: 0.03,
    paciencia: 60,
    limiar: 0.5,
    semente: 2026,
    features: ["hora", "servico"]
  };
  assert.equal(contexto.AprendizadoMaquinaValidator.validarConfiguracao(base), true);
  assert.throws(() => contexto.AprendizadoMaquinaValidator.validarConfiguracao(
    Object.assign({}, base, { neuronios: 0 })
  ), /neurônios/);
  assert.throws(() => contexto.AprendizadoMaquinaValidator.validarConfiguracao(
    Object.assign({}, base, { epocas: 0 })
  ), /épocas/);
});
