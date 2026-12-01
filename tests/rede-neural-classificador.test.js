/**
 * Entidade: AprendizadoMaquina
 * Responsabilidade: testar a rede neural usada na classificação binária.
 *
 * Verifica aprendizado, seleção por validação, reprodutibilidade, métricas
 * e rejeição de dados e configurações incompatíveis.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const raiz = path.resolve(__dirname, "..");
const contexto = { Math, Number, String, Array, Object, JSON, isFinite, Infinity };
vm.runInNewContext(
  fs.readFileSync(path.join(raiz, "RedeNeuralClassificador.js"), "utf8"),
  contexto,
  { filename: "RedeNeuralClassificador.js" }
);
const rede = contexto.RedeNeuralClassificador;

function criarConjunto() {
  const entradas = [];
  const rotulos = [];
  for (let i = 0; i < 100; i++) {
    const valor = (i % 20) / 19;
    entradas.push([valor, (i % 7) / 7]);
    rotulos.push(valor >= 0.5 ? 1 : 0);
  }
  return {
    treino: entradas.slice(0, 80),
    rotulosTreino: rotulos.slice(0, 80),
    validacao: entradas.slice(80),
    rotulosValidacao: rotulos.slice(80)
  };
}

function treinar(config) {
  const dados = criarConjunto();
  return rede.treinar(
    dados.treino, dados.rotulosTreino,
    dados.validacao, dados.rotulosValidacao,
    Object.assign({ neuronios: 8, epocas: 700, taxaAprendizado: 0.05, paciencia: 100, semente: 42 }, config || {})
  );
}

test("rede neural aprende classes binárias e retorna escore entre zero e um", () => {
  const modelo = treinar();
  const baixo = rede.prever(modelo, [0.1, 0.2]);
  const alto = rede.prever(modelo, [0.9, 0.2]);

  assert.equal(modelo.algoritmo, "REDE_NEURAL");
  assert.equal(modelo.versao, 1);
  assert.ok(baixo.escore >= 0 && baixo.escore <= 1);
  assert.ok(alto.escore >= 0 && alto.escore <= 1);
  assert.equal(baixo.classe, "RISCO_MENOR");
  assert.equal(alto.classe, "RISCO_ELEVADO");
  assert.ok(modelo.treinamento.melhorEpoca >= 1);
  assert.ok(Number.isFinite(modelo.treinamento.perdaValidacao));
});

test("treinamento é reproduzível quando utiliza a mesma semente", () => {
  const primeiro = treinar();
  const segundo = treinar();
  assert.equal(rede.prever(primeiro, [0.73, 0.4]).escore,
    rede.prever(segundo, [0.73, 0.4]).escore);
  assert.equal(primeiro.treinamento.melhorEpoca, segundo.treinamento.melhorEpoca);
});

test("avaliação calcula matriz de confusão e métricas no conjunto separado", () => {
  const modelo = treinar();
  const dados = criarConjunto();
  const metricas = rede.avaliar(modelo, dados.validacao, dados.rotulosValidacao);

  assert.equal(metricas.quantidade, 20);
  assert.equal(metricas.acuracia, 1);
  assert.equal(metricas.precisao, 1);
  assert.equal(metricas.recall, 1);
  assert.equal(metricas.f1, 1);
  assert.equal(metricas.falsosPositivos, 0);
  assert.equal(metricas.falsosNegativos, 0);
});

test("treinamento rejeita conjunto sem as duas classes e rótulos inválidos", () => {
  const dados = criarConjunto();
  assert.throws(() => rede.treinar(
    dados.treino, dados.rotulosTreino.map(() => 0),
    dados.validacao, dados.rotulosValidacao
  ), /duas classes/);
  assert.throws(() => rede.treinar(
    dados.treino, dados.rotulosTreino.map((valor, indice) => indice === 0 ? 2 : valor),
    dados.validacao, dados.rotulosValidacao
  ), /exclusivamente 0 ou 1/);
});

test("treinamento rejeita vetores inconsistentes e parâmetros fora dos limites", () => {
  assert.throws(() => rede.treinar(
    [[0.1], [0.9, 0.2]], [0, 1], [[0.2]], [0]
  ), /Entrada inválida/);
  assert.throws(() => rede.normalizarConfiguracao({ neuronios: 0 }), /neurônios/);
  assert.throws(() => rede.normalizarConfiguracao({ taxaAprendizado: 2 }), /taxa de aprendizado/);
  assert.throws(() => rede.normalizarConfiguracao({ limiar: 1 }), /limiar/);
});

test("previsão rejeita vetor incompatível com o modelo", () => {
  const modelo = treinar();
  assert.throws(() => rede.prever(modelo, [0.2]), /incompatível/);
  assert.throws(() => rede.prever({ algoritmo: "KNN" }, [0.2, 0.3]), /incompatível/);
});
