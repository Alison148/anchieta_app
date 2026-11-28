/* ==========================================================================
   geo.js — cálculos geográficos e calibração (compartilhado por index/mapa)
   ========================================================================== */
(function () {
  "use strict";

  const R_TERRA = 6371000; // raio médio da Terra (m)
  const rad = (g) => (g * Math.PI) / 180;
  const grau = (r) => (r * 180) / Math.PI;

  const Geo = {
    /** Distância em metros entre {lat,lon} a e b (fórmula de Haversine). */
    distancia(a, b) {
      const dLat = rad(b.lat - a.lat);
      const dLon = rad(b.lon - a.lon);
      const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
      return 2 * R_TERRA * Math.asin(Math.min(1, Math.sqrt(h)));
    },

    /** Rumo (azimute) de a para b, em graus a partir do norte verdadeiro (0–360). */
    rumo(a, b) {
      const f1 = rad(a.lat), f2 = rad(b.lat), dl = rad(b.lon - a.lon);
      const y = Math.sin(dl) * Math.cos(f2);
      const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
      return (grau(Math.atan2(y, x)) + 360) % 360;
    },

    /** Normaliza um ângulo para o intervalo (-180, 180]. */
    norm180(a) {
      a = ((a + 180) % 360 + 360) % 360 - 180;
      return a === -180 ? 180 : a;
    },

    norm360(a) {
      return ((a % 360) + 360) % 360;
    },

    formatarDistancia(m) {
      if (m == null || !isFinite(m)) return "—";
      if (m < 1000) return Math.round(m) + " m";
      return (m / 1000).toFixed(2).replace(".", ",") + " km";
    },

    pontoCardeal(g) {
      const nomes = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"];
      return nomes[Math.round(Geo.norm360(g) / 45) % 8];
    },

    rad, grau
  };

  /* ---------------- Calibração (sobrepõe coordenadas no aparelho) -------- */
  const CHAVE_CALIB = "raAnchieta.calibracao.v1";
  const CHAVE_AJUSTE = "raAnchieta.ajusteBussola.v1";

  function lerJSON(chave, padrao) {
    try {
      const v = localStorage.getItem(chave);
      return v ? JSON.parse(v) : padrao;
    } catch (e) {
      return padrao;
    }
  }
  function gravarJSON(chave, valor) {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
      return true;
    } catch (e) {
      return false;
    }
  }

  const Calibracao = {
    ler() { return lerJSON(CHAVE_CALIB, {}); },
    gravar(id, lat, lon, precisao) {
      const c = Calibracao.ler();
      c[id] = { lat: +lat.toFixed(7), lon: +lon.toFixed(7), precisao: Math.round(precisao || 0), em: new Date().toISOString() };
      return gravarJSON(CHAVE_CALIB, c);
    },
    remover(id) {
      const c = Calibracao.ler();
      delete c[id];
      return gravarJSON(CHAVE_CALIB, c);
    },
    limpar() { return gravarJSON(CHAVE_CALIB, {}); },

    /** Devolve cópias dos pontos com as coordenadas calibradas aplicadas. */
    aplicar(pontos) {
      const c = Calibracao.ler();
      return pontos.map((p) => {
        const o = c[p.id];
        return o ? Object.assign({}, p, { lat: o.lat, lon: o.lon, calibrado: true }) : Object.assign({}, p);
      });
    },

    /** Ajuste fino da bússola em graus (somado à declinação). */
    lerAjuste() { return +lerJSON(CHAVE_AJUSTE, 0) || 0; },
    gravarAjuste(g) { return gravarJSON(CHAVE_AJUSTE, Math.round(Geo.norm180(g) * 10) / 10); }
  };

  window.Geo = Geo;
  window.Calibracao = Calibracao;
})();
