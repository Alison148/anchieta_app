/* ==========================================================================
   componentes.js — componentes A-Frame do projeto
   --------------------------------------------------------------------------
   1) sistema "arjs" (stub): o build "new-location-only" do AR.js 3.4.x chama
      sceneEl.systems.arjs._displayErrorPopup(), mas esse build não registra o
      sistema. No Safari (iPhone) isso gera um erro que impede a câmera GPS de
      iniciar. Registramos um sistema mínimo que repassa as mensagens ao app.
   2) marcador-pino: pino 3D de localização + rótulo com o nome do prédio logo
      acima. Sempre vira para a câmera e mantém tamanho legível a distância.
   3) campus-simulado: extrusão 3D dos prédios (só no modo simulação).
   ========================================================================== */
(function () {
  "use strict";
  const THREE = AFRAME.THREE;

  /* ---------------------------------------------------------------- 1 --- */
  if (!AFRAME.systems.arjs) {
    AFRAME.registerSystem("arjs", {
      _displayErrorPopup: function (msg) {
        if (window.RAApp && window.RAApp.erroARjs) window.RAApp.erroARjs(msg);
        else console.warn("[AR.js]", msg);
      }
    });
  }

  /* ---------------------------------------------------------------- 2 --- */
  const LARGURA_CANVAS = 512;
  const ALTURA_CANVAS = 184;

  function retanguloArredondado(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  AFRAME.registerComponent("marcador-pino", {
    schema: {
      nome: { type: "string", default: "Ponto" },
      cor: { type: "color", default: "#e53935" },
      tamanho: { type: "number", default: 0.075 },   // escala por metro de distância
      distanciaMin: { type: "number", default: 12 }, // abaixo disso o tamanho não diminui
      distanciaMax: { type: "number", default: 1500 }
    },

    init: function () {
      this.vCam = new THREE.Vector3();
      this.vPino = new THREE.Vector3();
      this.textoDistancia = "";
      this.localizado = false;
      this.naMira = false;
      this.fase = Math.random() * Math.PI * 2;

      // raiz: gira para a câmera (só no eixo Y) e recebe a escala
      this.raiz = new THREE.Group();
      this.flutuante = new THREE.Group(); // leve animação de "flutuar"
      this.raiz.add(this.flutuante);

      // --- pino (cone + esfera + furo branco), ponta na origem ------------
      const mat = new THREE.MeshStandardMaterial({
        color: this.data.cor,
        emissive: this.data.cor,
        emissiveIntensity: 0.35,
        roughness: 0.4,
        metalness: 0.05
      });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.43, 1.0, 32), mat);
      cone.rotation.x = Math.PI; // ponta para baixo
      cone.position.y = 0.5;
      const esfera = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 24), mat);
      esfera.position.y = 1.12;
      const furo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 1.04, 32),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      furo.rotation.x = Math.PI / 2;
      furo.position.y = 1.12;
      this.flutuante.add(cone, esfera, furo);

      // --- rótulo (canvas → textura) logo acima do pino -------------------
      this.canvas = document.createElement("canvas");
      this.canvas.width = LARGURA_CANVAS;
      this.canvas.height = ALTURA_CANVAS;
      this.textura = new THREE.CanvasTexture(this.canvas);
      this.textura.minFilter = THREE.LinearFilter;
      this.textura.generateMipmaps = false;
      const largura = 3.4;
      const altura = (largura * ALTURA_CANVAS) / LARGURA_CANVAS;
      this.rotulo = new THREE.Mesh(
        new THREE.PlaneGeometry(largura, altura),
        new THREE.MeshBasicMaterial({ map: this.textura, transparent: true, depthWrite: false, side: THREE.DoubleSide })
      );
      this.yRotulo = 1.62 + 0.22 + altura / 2;
      this.alturaRotulo = altura;
      this.deslocamento = 0;
      this.rotulo.position.y = this.yRotulo;
      this.rotulo.renderOrder = 10;
      this.flutuante.add(this.rotulo);

      // haste que liga o pino ao rótulo quando ele precisa subir
      this.haste = new THREE.Mesh(
        new THREE.PlaneGeometry(0.06, 1),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })
      );
      this.haste.visible = false;
      this.flutuante.add(this.haste);

      this.desenharRotulo();
      this.el.setObject3D("pino", this.raiz);
    },

    desenharRotulo: function () {
      const ctx = this.canvas.getContext("2d");
      const W = LARGURA_CANVAS, H = ALTURA_CANVAS;
      ctx.clearRect(0, 0, W, H);
      const borda = this.localizado ? "#43a047" : this.naMira ? "#ffd54f" : this.data.cor;
      retanguloArredondado(ctx, 8, 8, W - 16, H - 16, 34);
      ctx.fillStyle = "rgba(18, 20, 28, 0.84)";
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = borda;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      let tam = 70;
      const fonte = (t) => `700 ${t}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
      ctx.font = fonte(tam);
      const titulo = (this.localizado ? "✓ " : "") + this.data.nome;
      while (ctx.measureText(titulo).width > W - 60 && tam > 30) { tam -= 4; ctx.font = fonte(tam); }
      ctx.fillText(titulo, W / 2, this.textoDistancia ? 74 : H / 2);

      if (this.textoDistancia) {
        ctx.font = `600 46px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
        ctx.fillStyle = "#ffd54f";
        ctx.fillText(this.textoDistancia, W / 2, 138);
      }
      this.textura.needsUpdate = true;
    },

    setDistancia: function (metros) {
      const t = window.Geo ? window.Geo.formatarDistancia(metros) : Math.round(metros) + " m";
      if (t !== this.textoDistancia) {
        this.textoDistancia = t;
        this.desenharRotulo();
      }
    },

    /** Sobe o rótulo (em unidades locais) quando outro prédio está na frente. */
    setDeslocamentoRotulo: function (d) {
      d = Math.round(Math.max(0, d) * 20) / 20;
      if (d === this.deslocamento) return;
      this.deslocamento = d;
      this.rotulo.position.y = this.yRotulo + d;
      const base = 1.62, topo = this.yRotulo + d - this.alturaRotulo / 2;
      this.haste.visible = d > 0.05;
      this.haste.scale.y = Math.max(0.01, topo - base);
      this.haste.position.y = (base + topo) / 2;
    },

    setEstado: function (localizado, naMira) {
      if (localizado !== this.localizado || naMira !== this.naMira) {
        this.localizado = localizado;
        this.naMira = naMira;
        this.desenharRotulo();
      }
    },

    tick: function (t) {
      const cam = this.el.sceneEl.camera;
      if (!cam) return;
      cam.getWorldPosition(this.vCam);
      this.el.object3D.getWorldPosition(this.vPino);
      const dx = this.vCam.x - this.vPino.x;
      const dy = this.vCam.y - this.vPino.y;
      const dz = this.vCam.z - this.vPino.z;
      // "billboard": vira a frente (+Z) para a câmera, mantendo o pino em pé
      this.raiz.rotation.y = Math.atan2(dx, dz);
      // escala proporcional à distância => tamanho aparente constante
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      this.raiz.scale.setScalar(Math.max(d, this.data.distanciaMin) * this.data.tamanho);
      this.flutuante.position.y = 0.1 * Math.sin(t / 420 + this.fase);
      // coordenadas do AR.js são Web Mercator (≈ 1,09 × metros reais nesta latitude)
      this.raiz.visible = d < this.data.distanciaMax * 1.1;
    },

    remove: function () {
      this.el.removeObject3D("pino");
      this.textura.dispose();
    }
  });

  /* ---------------------------------------------------------------- 3 --- */
  AFRAME.registerComponent("campus-simulado", {
    init: function () {
      const camEl = document.querySelector("[gps-new-camera]");
      const gps = camEl && camEl.components["gps-new-camera"];
      if (!gps || !window.CONTORNOS_CAMPUS) return;
      const grupo = new THREE.Group();
      const matParede = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.9 });
      const matTeto = new THREE.MeshStandardMaterial({ color: 0x8d939e, roughness: 0.9 });
      let cx = 0, cz = 0, n = 0;

      window.CONTORNOS_CAMPUS.forEach((pr) => {
        const pts = pr.contorno.map((p) => gps.latLonToWorld(p[0], p[1])); // [x, z]
        const forma = new THREE.Shape();
        pts.forEach((p, i) => (i ? forma.lineTo(p[0], -p[1]) : forma.moveTo(p[0], -p[1])));
        const geo = new THREE.ExtrudeGeometry(forma, { depth: pr.altura, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2); // forma no plano XZ, extrusão para cima (+Y)
        const malha = new THREE.Mesh(geo, [matTeto, matParede]);
        grupo.add(malha);
        pts.forEach((p) => { cx += p[0]; cz += p[1]; n++; });
      });

      // chão com grade, centrado no campus
      cx /= n; cz /= n;
      const chao = new THREE.Mesh(
        new THREE.PlaneGeometry(1400, 1400),
        new THREE.MeshStandardMaterial({ color: 0x6f8f5e, roughness: 1 })
      );
      chao.rotation.x = -Math.PI / 2;
      chao.position.set(cx, -0.05, cz);
      const grade = new THREE.GridHelper(1400, 70, 0x557447, 0x557447);
      grade.position.set(cx, 0, cz);
      grupo.add(chao, grade);

      // Como na RA real (a imagem da câmera não tem profundidade), os pinos
      // devem aparecer por cima dos prédios: o campus é desenhado primeiro e,
      // em seguida, um objeto invisível limpa o buffer de profundidade.
      grupo.traverse((o) => { o.renderOrder = -10; });
      const limpador = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      limpador.frustumCulled = false;
      limpador.renderOrder = -9;
      limpador.onBeforeRender = (renderer) => renderer.clearDepth();
      grupo.add(limpador);
      this.el.setObject3D("campus", grupo);
    }
  });
})();
