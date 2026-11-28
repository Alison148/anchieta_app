/* ==========================================================================
   app.js — RA Campus Anchieta (Realidade Aumentada markerless por GPS)
   --------------------------------------------------------------------------
   Fluxo:
     tela inicial → [Iniciar] → permissões (bússola no iOS, câmera, GPS)
     → monta a cena A-Frame/AR.js → HUD (radar, cartões, mira) em tempo real
   Parâmetros de URL:
     ?sim=patio | anfi | norte | oeste | <lat>,<lon>   → modo simulação
     &camera=1                                          → usa a câmera na simulação
   ========================================================================== */
(function () {
  "use strict";

  const CFG = window.CONFIG;
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const ua = navigator.userAgent;

  const estado = {
    pontos: [],
    pos: null,          // posição aceita pela cena (AR.js)
    posBruta: null,     // última leitura do GPS (para o status)
    precisao: null,
    heading: null,      // rumo da câmera (graus, norte verdadeiro)
    pitch: 0,
    mobile: /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1),
    iOS: /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1),
    sim: null,
    ajusteManual: window.Calibracao.lerAjuste(),
    autoOffsetIOS: 0,
    iosInicializado: false,
    modoAlinhar: false,
    cena: null,
    camEl: null,
    iniciado: false,
    ultimoQuadro: performance.now(),
    chegouEm: null
  };

  /* ------------------------------------------------------------ início --- */
  function lerSimulacao() {
    const s = params.get("sim");
    if (!s) return null;
    const pre = window.POSICOES_SIMULACAO.find((p) => p.id === s);
    if (pre) return Object.assign({}, pre);
    const m = s.split(",").map(Number);
    if (m.length === 2 && m.every(isFinite)) return { id: "custom", nome: "Ponto escolhido no mapa", lat: m[0], lon: m[1] };
    return Object.assign({}, window.POSICOES_SIMULACAO[0]);
  }

  function prepararTelaInicial() {
    estado.sim = lerSimulacao();
    estado.pontos = window.Calibracao.aplicar(window.PONTOS.filter((p) => p.ativo !== false)).map((p) =>
      Object.assign(p, { dist: null, rumo: null, rel: null, tempoNaMira: 0, localizado: false, distLocalizacao: null, el: null })
    );

    const lista = $("#lista-inicial");
    lista.innerHTML = estado.pontos
      .map((p) => `<li><span class="bolinha">${p.sigla}</span>${p.nome}${p.calibrado ? ' <em class="tag">calibrado</em>' : ""}</li>`)
      .join("");

    const sel = $("#sel-simulacao");
    sel.innerHTML = window.POSICOES_SIMULACAO.map((p) => `<option value="${p.id}">${p.nome}</option>`).join("");
    if (estado.sim && estado.sim.id !== "custom") sel.value = estado.sim.id;

    if (estado.sim) {
      $("#btn-iniciar").textContent = "Iniciar simulação";
      $("#info-sim").hidden = false;
      $("#info-sim").textContent = "Modo simulação: " + estado.sim.nome;
    }

    const seguro = window.isSecureContext || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    if (!seguro) $("#aviso-https").hidden = false;

    $("#btn-iniciar").addEventListener("click", iniciar);
    $("#btn-simular").addEventListener("click", () => {
      location.search = "?sim=" + encodeURIComponent($("#sel-simulacao").value);
    });
  }

  function iniciar() {
    if (estado.iniciado) return;
    estado.iniciado = true;

    // iOS 13+: a permissão da bússola PRECISA ser pedida dentro do toque
    let permissaoOrientacao = Promise.resolve("granted");
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function") {
      permissaoOrientacao = DeviceOrientationEvent.requestPermission().catch(() => "denied");
    }

    $("#tela-inicial").classList.add("saindo");
    setTimeout(() => ($("#tela-inicial").hidden = true), 350);
    $("#hud").hidden = false;

    permissaoOrientacao.then((r) => {
      if (r !== "granted" && estado.mobile) {
        aviso(estado.iOS
          ? "Sem acesso à bússola: os pinos não vão girar com o celular. Libere em Ajustes › Safari › Movimento e Orientação e recarregue."
          : "Sem acesso aos sensores de movimento. Toque no cadeado da barra de endereço › Permissões › Sensores de movimento e recarregue.", "erro", 9000);
      }
    });

    const usarCamera = !estado.sim || estado.mobile || params.get("camera") === "1";
    if (usarCamera) iniciarCamera();
    else document.body.classList.add("sem-camera");

    montarCena();
    if (!estado.sim) iniciarStatusGPS();
    montarHUD();
    requestAnimationFrame(laco);
  }

  /* ------------------------------------------------------------ câmera --- */
  function iniciarCamera() {
    const video = $("#video-camera");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      aviso("Este navegador não permite acessar a câmera.", "erro", 8000);
      document.body.classList.add("sem-camera");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then((stream) => {
        video.srcObject = stream;
        return video.play();
      })
      .catch((e) => {
        document.body.classList.add("sem-camera");
        aviso("Câmera indisponível (" + (e.name || e) + "). Verifique a permissão do navegador.", "erro", 9000);
      });
  }

  /* -------------------------------------------------------------- cena --- */
  function fovAtual() {
    return window.innerHeight >= window.innerWidth ? CFG.fovRetrato : CFG.fovPaisagem;
  }

  function montarCena() {
    const cena = document.createElement("a-scene");
    cena.setAttribute("vr-mode-ui", "enabled: false");
    cena.setAttribute("device-orientation-permission-ui", "enabled: false");
    cena.setAttribute("loading-screen", "enabled: false");
    cena.setAttribute("renderer", "antialias: true; alpha: true; sortObjects: true");

    if (estado.sim) {
      // na simulação o GPS real não é usado (evita o pedido de permissão)
      try {
        navigator.geolocation.watchPosition = function () { return 0; };
        navigator.geolocation.clearWatch = function () {};
      } catch (e) { /* segue com forcarSimulacao() */ }
    }

    const cam = document.createElement("a-camera");
    let gpsAttr = `gpsMinDistance: ${CFG.gpsMinDistance}; positionMinAccuracy: ${CFG.gpsPrecisaoMinima}`;
    if (estado.sim) gpsAttr += `; simulateLatitude: ${estado.sim.lat}; simulateLongitude: ${estado.sim.lon}`;
    cam.setAttribute("gps-new-camera", gpsAttr);
    cam.setAttribute("fov", fovAtual());
    cam.setAttribute("near", "0.5");
    cam.setAttribute("far", "20000");
    cam.setAttribute("wasd-controls-enabled", "false");
    cam.setAttribute("look-controls", "magicWindowTrackingEnabled: false; touchEnabled: true; pointerLockEnabled: false");
    cena.appendChild(cam);

    // luzes (o pino usa material com sombreamento)
    const amb = document.createElement("a-entity");
    amb.setAttribute("light", "type: ambient; intensity: 0.75; color: #ffffff");
    const dir = document.createElement("a-entity");
    dir.setAttribute("light", "type: directional; intensity: 0.7; color: #ffffff");
    dir.setAttribute("position", "-1 2 1");
    cena.appendChild(amb);
    cena.appendChild(dir);

    // um marcador para cada prédio
    estado.pontos.forEach((p) => {
      const e = document.createElement("a-entity");
      e.setAttribute("position", `0 ${p.altura + CFG.alturaExtraPino} 0`);
      e.setAttribute("gps-new-entity-place", `latitude: ${p.lat}; longitude: ${p.lon}`);
      e.setAttribute("marcador-pino", { nome: p.nome, cor: p.cor, tamanho: CFG.tamanhoAparente, distanciaMax: CFG.distanciaMaximaExibicao });
      e.setAttribute("id", "pino-" + p.id);
      p.el = e;
      cena.appendChild(e);
    });

    // eventos do AR.js
    cam.addEventListener("gps-camera-update-position", (ev) => {
      const pos = ev.detail.position;
      estado.pos = { lat: pos.latitude, lon: pos.longitude };
      if (estado.sim) estado.precisao = 0;
      atualizarDistancias();
    });

    cena.addEventListener("loaded", () => {
      if (estado.sim) {
        // o gps-new-camera inicia o GPS real em play(); na simulação desligamos
        setTimeout(forcarSimulacao, 250);
        setTimeout(forcarSimulacao, 1200);
        if (!estado.mobile || params.get("predios3d") === "1") {
          const campus = document.createElement("a-entity");
          campus.setAttribute("campus-simulado", "");
          cena.appendChild(campus);
          document.body.classList.add("sim-3d");
        }
      }
      if (estado.mobile) {
        cam.setAttribute("arjs-device-orientation-controls", { smoothingFactor: CFG.suavizacaoBussola });
        setTimeout(() => { garantirSensores(); aplicarAjusteBussola(); }, 200);
        if (estado.iOS) window.addEventListener("deviceorientation", corrigirBussolaIOS);
      }
    });

    window.addEventListener("resize", () => cam.setAttribute("fov", fovAtual()));
    window.addEventListener("orientationchange", () => setTimeout(() => cam.setAttribute("fov", fovAtual()), 300));

    $("#area-cena").appendChild(cena);
    estado.cena = cena;
    estado.camEl = cam;
  }

  function forcarSimulacao() {
    const gps = estado.camEl && estado.camEl.components["gps-new-camera"];
    if (!gps || !estado.sim) return;
    gps.threeLoc.stopGps();
    gps.threeLoc.fakeGps(estado.sim.lon, estado.sim.lat);
  }

  function moverSimulacao(lat, lon, nome) {
    estado.sim = { id: "custom", nome: nome || "Simulação", lat, lon };
    forcarSimulacao();
    $("#modo").textContent = "SIMULAÇÃO";
  }

  /* ----------------------------------------------- bússola e correções --- */
  function controlesOrientacao() {
    const c = estado.camEl && estado.camEl.components["arjs-device-orientation-controls"];
    return c && c._orientationControls;
  }

  /* O AR.js liga os sensores chamando DeviceOrientationEvent.requestPermission()
     fora de um toque do usuário. Navegadores recentes (Safari e Chrome 15x)
     podem negar essa chamada e o pino deixa de girar. Garantimos aqui um
     ouvinte próprio que alimenta o controle de orientação do AR.js.          */
  function garantirSensores() {
    const o = controlesOrientacao();
    if (!o) return;
    o.smoothingFactor = CFG.suavizacaoBussola;
    let recebeu = false;
    const ouvir = (ev) => {
      if (ev.alpha == null && ev.beta == null) return;
      recebeu = true;
      // o AR.js ignora o alphaOffset quando alpha === 0 (teste "t.alpha ? … : 0")
      o.deviceOrientation = { alpha: ev.alpha === 0 ? 1e-6 : ev.alpha, beta: ev.beta, gamma: ev.gamma };
    };
    window.addEventListener(o.orientationChangeEventName || "deviceorientation", ouvir);
    window.addEventListener("orientationchange", () => { o.screenOrientation = window.orientation || 0; });
    setTimeout(() => {
      if (!recebeu && !estado.sim) {
        aviso("O sensor de orientação não respondeu. Verifique se o navegador tem permissão de movimento/orientação e recarregue.", "erro", 10000);
      }
    }, 5000);
  }

  function ajusteTotal() {
    return CFG.declinacaoMagnetica + estado.ajusteManual;
  }

  // alphaOffset maior gira a câmera para a esquerda (rumo menor)
  function aplicarAjusteBussola() {
    const ctrl = controlesOrientacao();
    if (ctrl) ctrl.alphaOffset = estado.autoOffsetIOS - Geo.rad(ajusteTotal());
  }

  // No iOS o "alpha" é relativo (zero arbitrário). Usamos webkitCompassHeading
  // (norte magnético, compensado de inclinação) para ancorar o rumo.
  function corrigirBussolaIOS(ev) {
    if (typeof ev.webkitCompassHeading !== "number" || ev.webkitCompassAccuracy < 0) return;
    if (estado.heading == null || Math.abs(estado.pitch) > 60) return;
    const alvo = ev.webkitCompassHeading + ajusteTotal();
    const erro = Geo.norm180(alvo - estado.heading);
    const k = estado.iosInicializado ? 0.06 : 1;
    if (Math.abs(erro) > 0.3 || !estado.iosInicializado) {
      estado.autoOffsetIOS -= Geo.rad(erro) * k;
      estado.iosInicializado = true;
      aplicarAjusteBussola();
    }
  }

  function alinharCom(p) {
    if (!estado.pos || estado.heading == null) {
      aviso("Aguarde o GPS e a bússola antes de alinhar.", "erro");
      return;
    }
    const delta = Geo.norm180(p.rumo - estado.heading);
    if (estado.camEl.components["arjs-device-orientation-controls"]) {
      estado.ajusteManual = Geo.norm180(estado.ajusteManual + delta);
      window.Calibracao.gravarAjuste(estado.ajusteManual);
      aplicarAjusteBussola();
    } else {
      girarVisao(p.rumo); // computador: só aponta a visão para o ponto
    }
    sairModoAlinhar();
    aviso(`Bússola alinhada com ${p.nome} (correção ${delta > 0 ? "+" : ""}${delta.toFixed(0)}°).`, "ok");
  }

  function zerarAjuste() {
    estado.ajusteManual = 0;
    window.Calibracao.gravarAjuste(0);
    aplicarAjusteBussola();
    aviso("Ajuste manual da bússola zerado (mantida a declinação de " + CFG.declinacaoMagnetica + "°).", "ok");
  }

  function entrarModoAlinhar() {
    estado.modoAlinhar = true;
    document.body.classList.add("alinhando");
    $("#faixa-alinhar").hidden = false;
  }
  function sairModoAlinhar() {
    estado.modoAlinhar = false;
    document.body.classList.remove("alinhando");
    $("#faixa-alinhar").hidden = true;
  }

  /* Computador / simulação: gira a visão (look-controls) para um rumo */
  function girarVisao(rumo) {
    const lc = estado.camEl && estado.camEl.components["look-controls"];
    if (!lc || !lc.yawObject) return;
    lc.yawObject.rotation.y = -Geo.rad(rumo);
    lc.pitchObject.rotation.x = Geo.rad(4);
  }

  /* --------------------------------------------------------- status GPS --- */
  function iniciarStatusGPS() {
    if (!navigator.geolocation) {
      aviso("Este navegador não oferece GPS (geolocalização).", "erro", 9000);
      return;
    }
    navigator.geolocation.watchPosition(
      (p) => {
        estado.posBruta = { lat: p.coords.latitude, lon: p.coords.longitude };
        estado.precisao = p.coords.accuracy;
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }
    );
  }

  /* ---------------------------------------------------------------- HUD --- */
  function montarHUD() {
    $("#modo").textContent = estado.sim ? "SIMULAÇÃO" : "AO VIVO";
    $("#modo").classList.toggle("sim", !!estado.sim);

    $("#cartoes").innerHTML = estado.pontos
      .map(
        (p) => `
      <button class="cartao" data-id="${p.id}" type="button">
        <span class="sigla" style="background:${p.cor}">${p.sigla}</span>
        <span class="texto"><b>${p.nome}</b><small class="dist">—</small></span>
        <svg class="seta" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 20 20 12 15.5 4 20Z"/></svg>
        <span class="selo">✓</span>
      </button>`
      )
      .join("");
    estado.pontos.forEach((p) => (p.cartao = $(`.cartao[data-id="${p.id}"]`)));

    $("#cartoes").addEventListener("click", (ev) => {
      const b = ev.target.closest(".cartao");
      if (!b) return;
      const p = estado.pontos.find((x) => x.id === b.dataset.id);
      if (estado.modoAlinhar) return alinharCom(p);
      if (!estado.mobile || estado.sim) girarVisao(p.rumo != null ? p.rumo : 0);
      if (p.rel != null) {
        const lado = Math.abs(p.rel) < 8 ? "à sua frente" : `vire ${Math.abs(p.rel).toFixed(0)}° para a ${p.rel > 0 ? "direita" : "esquerda"}`;
        aviso(`${p.nome}: ${Geo.formatarDistancia(p.dist)} — ${lado}.`, "info");
      }
    });

    $("#btn-alinhar").addEventListener("click", () => (estado.modoAlinhar ? sairModoAlinhar() : entrarModoAlinhar()));
    $("#btn-cancelar-alinhar").addEventListener("click", sairModoAlinhar);
    $("#btn-zerar-ajuste").addEventListener("click", () => { zerarAjuste(); sairModoAlinhar(); });
    $("#btn-menu").addEventListener("click", () => ($("#menu").hidden = !$("#menu").hidden));
    $("#btn-fechar-menu").addEventListener("click", () => ($("#menu").hidden = true));
    $("#btn-reiniciar-localizados").addEventListener("click", () => {
      estado.pontos.forEach((p) => { p.localizado = false; p.tempoNaMira = 0; p.distLocalizacao = null; });
      $("#menu").hidden = true;
      aviso("Contagem de pontos localizados reiniciada.", "info");
    });

    const selSim = $("#menu-sim");
    selSim.innerHTML =
      '<option value="">— posição simulada —</option>' +
      window.POSICOES_SIMULACAO.map((p) => `<option value="${p.id}">${p.nome}</option>`).join("");
    selSim.addEventListener("change", () => {
      const p = window.POSICOES_SIMULACAO.find((x) => x.id === selSim.value);
      if (!p) return;
      if (estado.sim) moverSimulacao(p.lat, p.lon, p.nome);
      else location.href = "index.html?sim=" + p.id;
      $("#menu").hidden = true;
    });

    // teclado (computador): setas giram a visão
    window.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      const lc = estado.camEl && estado.camEl.components["look-controls"];
      if (lc && lc.yawObject) lc.yawObject.rotation.y += Geo.rad(ev.key === "ArrowLeft" ? 10 : -10);
    });
  }

  const vDir = new AFRAME.THREE.Vector3();
  function lerOrientacaoCamera() {
    const cam = estado.cena && estado.cena.camera;
    if (!cam) return;
    cam.getWorldDirection(vDir);
    const horiz = Math.hypot(vDir.x, vDir.z);
    estado.pitch = Geo.grau(Math.atan2(vDir.y, horiz));
    if (horiz > 0.05) estado.heading = Geo.norm360(Geo.grau(Math.atan2(vDir.x, -vDir.z)));
  }

  function atualizarDistancias() {
    if (!estado.pos) return;
    estado.pontos.forEach((p) => {
      p.dist = Geo.distancia(estado.pos, p);
      p.rumo = Geo.rumo(estado.pos, p);
      const comp = p.el && p.el.components["marcador-pino"];
      if (comp && comp.canvas) comp.setDistancia(p.dist);
    });
  }

  let ultimaDistancia = 0;
  function laco(agora) {
    const dt = Math.min(250, agora - estado.ultimoQuadro);
    estado.ultimoQuadro = agora;
    if (agora - ultimaDistancia > 500) { ultimaDistancia = agora; atualizarDistancias(); }
    lerOrientacaoCamera();
    const fovV = fovAtual();
    const aspecto = window.innerWidth / window.innerHeight;
    const fovH = Geo.grau(2 * Math.atan(Math.tan(Geo.rad(fovV / 2)) * aspecto));
    const limiteMira = Math.min(fovH * 0.4, 14); // ponto perto do centro da tela

    let melhor = null;
    estado.pontos.forEach((p) => {
      p.rel = p.rumo != null && estado.heading != null ? Geo.norm180(p.rumo - estado.heading) : null;
      let naMira = false;
      if (p.rel != null && estado.pos && p.dist <= CFG.distanciaMaximaExibicao) {
        const elev = Geo.grau(Math.atan2(p.altura + CFG.alturaExtraPino - 1.6, Math.max(p.dist, 1)));
        const dentroV = Math.abs(elev - estado.pitch) < fovV / 2;
        naMira = Math.abs(p.rel) < limiteMira && dentroV;
        if (naMira && (!melhor || Math.abs(p.rel) < Math.abs(melhor.rel))) melhor = p;
      }
      p.tempoNaMira = naMira ? p.tempoNaMira + dt : 0;
      if (naMira && !p.localizado && p.tempoNaMira >= CFG.tempoParaLocalizar) marcarLocalizado(p);
    });

    empilharRotulos();
    estado.pontos.forEach((p) => {
      const comp = p.el && p.el.components["marcador-pino"];
      if (comp && comp.canvas) comp.setEstado(p.localizado, p === melhor);
    });

    atualizarHUD(melhor);
    desenharRadar();
    requestAnimationFrame(laco);
  }

  /* Rótulos de prédios na mesma direção se sobrepõem. Como a escala do pino é
     proporcional à distância, cada rótulo ocupa um retângulo de tamanho
     angular constante; posicionamos do mais perto para o mais longe e
     subimos o rótulo que colidir com outro já colocado.                     */
  function empilharRotulos() {
    const t = CFG.tamanhoAparente;
    const larg = Geo.grau(3.4 * t) + 0.8;          // largura angular (graus)
    const alt = Geo.grau(1.22 * t) + 0.4;          // altura angular (graus)
    const yBase = Geo.grau((1.62 + 0.22 + 0.61) * t);
    const colocados = [];
    estado.pontos
      .filter((p) => p.rumo != null && p.dist != null)
      .sort((a, b) => a.dist - b.dist)
      .forEach((p) => {
        const elev = Geo.grau(Math.atan2(p.altura + CFG.alturaExtraPino - 1.6, p.dist * 1.09));
        const y0 = elev + yBase;
        let y = y0, c, n = 0;
        const colide = () => colocados.find((o) => Math.abs(Geo.norm180(o.x - p.rumo)) < larg && Math.abs(o.y - y) < alt);
        while ((c = colide()) && n++ < 8) y = c.y + alt;
        colocados.push({ x: p.rumo, y });
        const comp = p.el && p.el.components["marcador-pino"];
        if (comp && comp.setDeslocamentoRotulo) comp.setDeslocamentoRotulo(Geo.rad(y - y0) / t);
      });
  }

  function marcarLocalizado(p) {
    p.localizado = true;
    p.distLocalizacao = p.dist;
    const ok = p.dist >= CFG.distanciaMinimaRequisito;
    aviso(`📍 ${p.nome} localizado a ${Geo.formatarDistancia(p.dist)}${ok ? " (≥ " + CFG.distanciaMinimaRequisito + " m ✓)" : ""}`, "ok", 3500);
    if (navigator.vibrate) navigator.vibrate(60);
  }

  let ultimoHUD = 0;
  function atualizarHUD(melhor) {
    const agora = performance.now();
    // mira: nome do ponto que está no centro
    $("#mira").classList.toggle("ativa", !!melhor);
    $("#mira-nome").textContent = melhor ? `${melhor.nome} · ${Geo.formatarDistancia(melhor.dist)}` : "";

    if (agora - ultimoHUD < 200) return;
    ultimoHUD = agora;

    // rumo
    $("#rumo").textContent = estado.heading == null ? "—" : `${Math.round(estado.heading)}° ${Geo.pontoCardeal(estado.heading)}`;

    // GPS
    const gps = $("#gps");
    let txt, cls;
    if (estado.sim) { txt = "GPS simulado"; cls = "ok"; }
    else if (estado.precisao == null) { txt = "Procurando GPS…"; cls = "espera"; }
    else if (!estado.pos) { txt = `GPS ±${Math.round(estado.precisao)} m (aguardando ≤ ${CFG.gpsPrecisaoMinima} m)`; cls = "ruim"; }
    else if (estado.precisao > CFG.gpsPrecisaoBoa) { txt = `GPS ±${Math.round(estado.precisao)} m · precisão baixa`; cls = "medio"; }
    else { txt = `GPS ±${Math.round(estado.precisao)} m`; cls = "ok"; }
    gps.textContent = txt;
    gps.className = "gps " + cls;

    // contador
    const n = estado.pontos.filter((p) => p.localizado).length;
    $("#contador").textContent = `${n}/${estado.pontos.length}`;
    $("#contador-box").classList.toggle("completo", n === estado.pontos.length);

    // cartões
    let maisPerto = null;
    estado.pontos.forEach((p) => {
      const c = p.cartao;
      if (!c) return;
      c.querySelector(".dist").textContent =
        p.dist == null ? "aguardando GPS" : p.localizado ? `${Geo.formatarDistancia(p.dist)} · localizado` : Geo.formatarDistancia(p.dist);
      c.querySelector(".seta").style.transform = `rotate(${p.rel == null ? 0 : p.rel}deg)`;
      c.classList.toggle("localizado", p.localizado);
      c.classList.toggle("na-mira", p === melhor);
      c.classList.toggle("longe", p.dist != null && p.dist > CFG.distanciaMaximaExibicao);
      if (p.dist != null && (!maisPerto || p.dist < maisPerto.dist)) maisPerto = p;
    });

    // chegada
    const chegada = $("#chegada");
    if (maisPerto && maisPerto.dist < CFG.raioChegada) {
      chegada.hidden = false;
      chegada.textContent = `Você está no ${maisPerto.nome}`;
    } else chegada.hidden = true;
  }

  /* -------------------------------------------------------------- radar --- */
  function desenharRadar() {
    const cv = $("#radar");
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const tam = cv.clientWidth;
    if (cv.width !== Math.round(tam * dpr)) { cv.width = cv.height = Math.round(tam * dpr); }
    const ctx = cv.getContext("2d");
    const r = cv.width / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.translate(r, r);

    // fundo
    ctx.fillStyle = "rgba(12,14,22,0.62)";
    ctx.beginPath(); ctx.arc(0, 0, r - 1, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = dpr;
    [0.33, 0.66, 0.98].forEach((f) => { ctx.beginPath(); ctx.arc(0, 0, (r - 2) * f, 0, 7); ctx.stroke(); });

    // cone do campo de visão (sempre para cima)
    const fovV = fovAtual();
    const fovH = Geo.grau(2 * Math.atan(Math.tan(Geo.rad(fovV / 2)) * (window.innerWidth / window.innerHeight)));
    ctx.fillStyle = "rgba(255,213,79,0.18)";
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.arc(0, 0, r - 2, Geo.rad(-90 - fovH / 2), Geo.rad(-90 + fovH / 2));
    ctx.closePath(); ctx.fill();

    const hdg = estado.heading || 0;
    // norte
    const aN = Geo.rad(-hdg - 90);
    ctx.fillStyle = "#ff5252";
    ctx.font = `700 ${11 * dpr}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("N", Math.cos(aN) * (r - 9 * dpr), Math.sin(aN) * (r - 9 * dpr));

    // pontos
    const alcance = CFG.alcanceRadar;
    estado.pontos.forEach((p) => {
      if (p.dist == null || p.rumo == null) return;
      const a = Geo.rad(p.rumo - hdg - 90);
      const fora = p.dist > alcance;
      const d = Math.min(p.dist, alcance) / alcance * (r - 12 * dpr);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      ctx.fillStyle = p.localizado ? "#43a047" : p.cor;
      ctx.beginPath(); ctx.arc(x, y, (fora ? 5 : 7.5) * dpr, 0, 7); ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = `700 ${8.5 * dpr}px system-ui, sans-serif`;
      if (!fora) ctx.fillText(p.sigla, x, y + 0.5);
    });

    // você
    ctx.fillStyle = "#29b6f6";
    ctx.beginPath(); ctx.arc(0, 0, 4.5 * dpr, 0, 7); ctx.fill();
  }

  /* -------------------------------------------------------------- avisos --- */
  let idAviso = 0;
  function aviso(texto, tipo, ms) {
    const box = $("#avisos");
    if (!box) return console.log(texto);
    const el = document.createElement("div");
    el.className = "aviso " + (tipo || "info");
    el.textContent = texto;
    el.dataset.id = ++idAviso;
    box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => el.classList.add("sumindo"), (ms || 2800) - 300);
    setTimeout(() => el.remove(), ms || 2800);
  }

  const TRADUCOES = {
    "User denied access to GPS.": "Acesso ao GPS negado. Libere a localização para este site nas configurações do navegador.",
    "GPS satellites not available.": "Sinal de GPS indisponível. Vá para uma área aberta.",
    "Timeout communicating with GPS satellites - try moving to a more open area.": "O GPS demorou a responder. Tente em uma área mais aberta.",
    "After camera permission prompt, please tap the screen to activate geolocation.": "Toque na tela uma vez para ativar a bússola.",
    "Please enable device orientation in Settings > Safari > Motion & Orientation Access.": "Ative Ajustes › Safari › Acesso a Movimento e Orientação."
  };

  window.RAApp = {
    estado,
    aviso,
    girarVisao,
    moverSimulacao,
    erroARjs: (msg) => aviso(TRADUCOES[msg] || msg, "erro", 8000)
  };

  document.addEventListener("DOMContentLoaded", prepararTelaInicial);
})();
