# RA Campus Anchieta — Realidade Aumentada Markerless

Atividade 03 · Grupo Anchieta · Prof. Clayton Valdo

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAlison148%2Fra-campus-anchieta&project-name=ra-campus-anchieta)

App web de **Realidade Aumentada markerless (por GPS)**. Ele mostra, sobre a imagem da câmera do celular, um **pino de localização** em cada prédio do Campus Prof. Pedro C. Fornari (UniAnchieta, Jundiaí/SP), com o **nome do prédio logo acima** e a distância até o usuário.

Pontos mapeados: **Prédio 1, Prédio 2, Prédio 3, Prédio 4 e Anfiteatro**. Os pontos ficam a no mínimo 86 m uns dos outros (o requisito é 50 m).

## Como usar
1. Abra o endereço **https://** do app no celular (Chrome no Android, Safari no iPhone).
2. Toque em **Iniciar RA** e permita **câmera**, **localização** e **movimento**.
3. Segure o celular em pé, ao ar livre, e gire devagar. Quando um pino passa pela mira central, ele conta como **localizado** (o contador mostra x/5).
4. Se os pinos estiverem girados em relação aos prédios, toque em 🧭, aponte a mira para um prédio visível e toque no cartão dele.

### Modo simulação (testar sem estar no campus)
- `index.html?sim=patio` · `?sim=anfi` · `?sim=norte` · `?sim=oeste`, ou `?sim=<lat>,<lon>`
- No computador, arraste o mouse ou use ← → para girar. O campus aparece em 3D (contornos do OpenStreetMap).
- Em `mapa.html`, toque em qualquer lugar do mapa → **Abrir RA simulando aqui**.

## Estrutura
```
ra-campus-anchieta/
├── index.html              Tela inicial + HUD + cena de RA
├── mapa.html               Mapa (Leaflet/OSM) + calibração no local
├── sobre.html              Informações do projeto e integrantes
├── entrega.html            Página de entrega (links, QR Code, mapa, requisitos)
├── vercel.json             Configuração da Vercel (site estático, cabeçalhos, cache)
├── manifest.webmanifest    Permite "Adicionar à tela inicial" (PWA)
├── css/estilo.css          Estilos (tela inicial, HUD, cartões, radar)
├── js/
│   ├── pontos.js           ★ Pontos (lat/lon/altura) e configurações
│   ├── geo.js              Haversine, rumo, calibração (localStorage)
│   ├── componentes.js      Componentes A-Frame: marcador-pino, campus-simulado, stub "arjs"
│   ├── app.js              Fluxo do app, permissões, bússola, HUD, radar, "localizado"
│   └── contornos-campus.js Contornos dos prédios (modo simulação)
├── assets/                 Ícones do app
└── vendor/                 A-Frame 1.3.0, AR.js 3.4.8 (location-only), Leaflet 1.9.4
```

## Publicar na Vercel (grátis, com HTTPS)
O projeto é um site estático: não tem build nem `package.json`. O `vercel.json` já seleciona o preset **Other** (`"framework": null`), libera câmera, GPS e sensores no cabeçalho `Permissions-Policy` e põe as bibliotecas de `vendor/` em cache.

**Opção A — pelo GitHub (recomendada; cada atualização no repositório publica sozinha)**
1. Envie **o conteúdo** desta pasta para o repositório `Alison148/ra-campus-anchieta` (**Add file › Upload files**; o `index.html` e o `vercel.json` ficam na raiz) e clique em **Commit changes**.
2. Entre em [vercel.com/new](https://vercel.com/new) com a conta do GitHub e clique em **Import** ao lado de `ra-campus-anchieta`.
3. Confira: *Framework Preset* = **Other**, *Root Directory* = `./`, sem *Build Command*. Clique em **Deploy**.
4. Em segundos o app fica em `https://<nome-do-projeto>.vercel.app` (a Vercel mostra o endereço final na tela de sucesso).

Ou use o botão **Deploy with Vercel** acima, depois que o repositório tiver os arquivos.

**Opção B — pela linha de comando (sem GitHub)**
```bash
npm i -g vercel        # uma vez
cd ra-campus-anchieta
vercel                 # login + cria o projeto (aceite as respostas padrão)
vercel --prod          # publica em produção
```

Depois de publicar, a página de entrega fica em `https://<nome-do-projeto>.vercel.app/entrega.html` e já usa o próprio endereço nos botões e no QR Code.

### Alternativa: GitHub Pages
**Settings › Pages › Deploy from a branch › main / (root) › Save** → `https://alison148.github.io/ra-campus-anchieta/`.

> Câmera, GPS e bússola **só funcionam em HTTPS** (ou `localhost`). Abrir o `index.html` direto do arquivo não funciona.

Teste local: `python3 -m http.server 8000` e abra `http://localhost:8000/?sim=patio`.

## Ajustes rápidos (js/pontos.js)
| Configuração | Padrão | Para que serve |
|---|---|---|
| `declinacaoMagnetica` | −21,9° | Converte o norte magnético da bússola em norte verdadeiro (NOAA WMM-2025) |
| `tamanhoAparente` | 0,045 | Tamanho do pino na tela |
| `gpsPrecisaoMinima` | 100 m | Leituras de GPS piores que isso são ignoradas |
| `gpsMinDistance` | 3 m | Só move a câmera virtual depois de andar 3 m (evita tremor) |
| `fovRetrato` / `fovPaisagem` | 62° / 46° | Campo de visão vertical da câmera |

## Créditos
Dados de mapa © colaboradores do OpenStreetMap (ODbL) · A-Frame e AR.js (MIT) · Leaflet (BSD-2).
