/* ==========================================================================
   RA Campus Anchieta — pontos de interesse e configurações
   --------------------------------------------------------------------------
   Coordenadas (WGS-84) = centróide do contorno de cada prédio no
   OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL).
   Campus Prof. Pedro C. Fornari — Av. Dr. Adoniro Ladeira, 94, Jundiaí/SP.

   Para corrigir um ponto no local, use a página "Mapa e calibração"
   (mapa.html): ela grava a posição do celular e sobrepõe estes valores
   sem precisar editar este arquivo.
   ========================================================================== */

window.PONTOS = [
  {
    id: "predio1",
    nome: "Prédio 1",
    sigla: "1",
    lat: -23.214413,
    lon: -46.891534,
    altura: 8,        // altura aproximada do prédio em metros (2 pavimentos)
    cor: "#e53935",
    ativo: true,
    osm: "way/449951456"
  },
  {
    id: "predio2",
    nome: "Prédio 2",
    sigla: "2",
    lat: -23.212857,
    lon: -46.892941,
    altura: 15,       // 4 pavimentos
    cor: "#e53935",
    ativo: true,
    osm: "way/449951460"
  },
  {
    id: "predio3",
    nome: "Prédio 3",
    sigla: "3",
    lat: -23.213952,
    lon: -46.892898,
    altura: 8,
    cor: "#e53935",
    ativo: true,
    osm: "way/449951461"
  },
  {
    id: "predio4",
    nome: "Prédio 4",
    sigla: "4",
    lat: -23.214528,
    lon: -46.893464,
    altura: 8,
    cor: "#e53935",
    ativo: true,
    osm: "way/449951463"
  },
  {
    id: "anfiteatro",
    nome: "Anfiteatro",
    sigla: "A",
    lat: -23.21533,
    lon: -46.891168,
    altura: 6,
    cor: "#e53935",
    ativo: true,
    osm: "way/449951464"
  },

  /* ---- Pontos extras (desativados). Mude "ativo" para true se quiser. ----
     A Biblioteca fica a ~48 m do Prédio 2, abaixo dos 50 m pedidos.        */
  {
    id: "administrativo",
    nome: "Prédio Administrativo",
    sigla: "Ad",
    lat: -23.213797,
    lon: -46.892064,
    altura: 6,
    cor: "#fb8c00",
    ativo: false,
    osm: "way/449951458"
  },
  {
    id: "biblioteca",
    nome: "Biblioteca",
    sigla: "B",
    lat: -23.213194,
    lon: -46.892647,
    altura: 11,
    cor: "#fb8c00",
    ativo: false,
    osm: "way/449951459"
  }
];

/* Posições prontas para o modo simulação (?sim=<id>) — todas a 55 m ou mais
   de qualquer ponto, sobre vias internas do campus.                         */
window.POSICOES_SIMULACAO = [
  { id: "patio",   nome: "Pátio central (entre Prédios 1 e 3)", lat: -23.2142697, lon: -46.8921813 },
  { id: "anfi",    nome: "Via do Anfiteatro / estacionamento",  lat: -23.2149161, lon: -46.8918881 },
  { id: "norte",   nome: "Via norte (perto do Prédio 2)",       lat: -23.2130189, lon: -46.8923808 },
  { id: "oeste",   nome: "Via oeste (ao lado do Prédio 4)",     lat: -23.2139338, lon: -46.8934424 }
];

window.CONFIG = {
  titulo: "RA Campus Anchieta",

  /* Declinação magnética no campus (NOAA, modelo WMM-2025, nov/2026):
     -21,9° (norte magnético a oeste do norte verdadeiro). A bússola do
     celular mede o norte magnético; o app soma este valor para obter o
     norte verdadeiro, que é a referência das coordenadas.                  */
  declinacaoMagnetica: -21.9,

  distanciaMinimaRequisito: 50,   // m — requisito da atividade
  distanciaMaximaExibicao: 1500,  // m — pontos mais longe que isso ficam ocultos
  raioChegada: 25,                // m — "Você chegou ao ..."

  gpsMinDistance: 3,              // m — só move a câmera se andar 3 m (evita tremor)
  gpsPrecisaoMinima: 100,         // m — ignora leituras de GPS piores que isso
  gpsPrecisaoBoa: 25,             // m — acima disso o app mostra "precisão baixa"

  alturaExtraPino: 2,             // m acima do telhado onde fica a ponta do pino
  tamanhoAparente: 0.045,         // escala do pino por metro de distância
  suavizacaoBussola: 0.35,        // 1 = sem suavização; menor = mais suave

  fovRetrato: 62,                 // campo de visão vertical da câmera (graus)
  fovPaisagem: 46,

  tempoParaLocalizar: 700,        // ms com o ponto na mira para contar "localizado"
  alcanceRadar: 350               // m — raio do radar
};
