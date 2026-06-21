# Cómo correr Synesthesia en el iPhone (vía Expo Go) — runbook que funcionó

Contexto: proyecto Expo SDK 54 en `artifacts/synesthesia`, dentro de un Replit (pnpm workspace).
El iPhone NO está en la misma red que Replit, así que hace falta un túnel público.

## Qué NO funcionó (y por qué) — para no perder tiempo de nuevo

1. **`npx expo start --tunnel`** → falla con:
   `CommandError: TypeError: Cannot read properties of undefined (reading 'body')`
   Causa real (ngrok): `ERR_NGROK_4018` (sin authtoken) y, una vez puesto el token, `ERR_NGROK_121`:
   el agente ngrok que trae `@expo/ngrok` es **v2.3.41** y la cuenta gratuita exige **≥ 3.20.0**.
   → El subdominio `.exp.direct` SOLO es alcanzable con plan **pago** de ngrok.

2. **Túnel de Cloudflare (`*.trycloudflare.com`)** → el server andaba perfecto, pero
   **mi red bloquea `trycloudflare.com`** (ni Safari lo abre). Descartado por la red, no por el server.

3. **Subdominio nativo de Replit (`*.expo.worf.replit.dev`)** → el server respondía, pero el
   iPhone no resolvía el DNS de ese subdominio ("hostname could not be found").

## Lo que SÍ funcionó: ngrok con el agente v3 moderno

Necesitás un **authtoken gratuito** de ngrok: https://dashboard.ngrok.com/get-started/your-authtoken
(El mío está guardado; si Replit borra la config hay que volver a ponerlo — paso 2.)

### Paso 0 — Ubicarse en el proyecto
```bash
cd /home/runner/workspace/artifacts/synesthesia
```

### Paso 1 — Descargar el agente ngrok v3 (una vez por sesión; Replit lo borra al reiniciar)
```bash
cd /tmp
curl -sL -o ngrok-v3.tgz "https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-amd64.tgz"
tar xzf ngrok-v3.tgz && chmod +x ngrok
./ngrok --version   # debe decir 3.x (>= 3.20)
```

### Paso 2 — Cargar el authtoken
```bash
/tmp/ngrok config add-authtoken <TU_AUTHTOKEN_DE_NGROK>
```

### Paso 3 — Levantar el túnel ngrok hacia el puerto de Metro (18676)
> Uso 18676 porque el 8081 (default de Expo) lo ocupa otro artifact del workspace.
> Para ngrok da igual el puerto: cualquiera libre sirve, solo tiene que coincidir con el de Metro.
```bash
/tmp/ngrok http 18676 --log=stdout --log-format=json > /tmp/ngrok3.log 2>&1 &
```

### Paso 4 — Obtener la URL pública del túnel
```bash
curl -s http://127.0.0.1:4040/api/tunnels | grep -o 'https://[a-z0-9-]*\.ngrok-free\.dev'
```
Esto imprime algo como: `https://subperitoneal-amara-procrastinatively.ngrok-free.dev`
(La URL CAMBIA cada vez que reiniciás ngrok en plan gratuito.)

### Paso 5 — Levantar Metro apuntando a esa URL
Reemplazá `NG=...` por el HOST que te dio el paso 4 (sin `https://`).
**Importante:** usar `nohup ... &` para que NO se muera el proceso.
```bash
cd /home/runner/workspace/artifacts/synesthesia
NG="subperitoneal-amara-procrastinatively.ngrok-free.dev"   # <-- cambiar por el tuyo
CI=1 \
EXPO_PACKAGER_PROXY_URL="https://$NG" \
EXPO_PUBLIC_DOMAIN="$NG" \
EXPO_PUBLIC_REPL_ID="$REPL_ID" \
REACT_NATIVE_PACKAGER_HOSTNAME="$NG" \
nohup pnpm exec expo start --port 18676 > /tmp/expo.log 2>&1 &
disown
```

### Paso 6 — Verificar que todo responde (opcional pero recomendado)
```bash
NG="subperitoneal-amara-procrastinatively.ngrok-free.dev"   # <-- el tuyo
# manifest por el túnel (debe ser HTTP 200 y JSON, no HTML):
curl -s -A "okhttp/4.9" -H "expo-platform: ios" -H "Accept: application/expo+json" \
  -o /dev/null -w "%{http_code}\n" "https://$NG/"
```

### Paso 7 — La URL para Expo Go y el QR
La URL final es:
```
exp://<TU_HOST>.ngrok-free.dev
```
En el iPhone: abrir **Expo Go** → "Enter URL manually" → pegar esa URL.
(O escanear el QR que genera Expo / el que te paso en el chat.)

## Notas / por qué cada cosa
- **`nohup ... & disown`**: sin esto, el proceso de Metro se cerraba solo.
- **`CI=1`**: modo no interactivo (no pide input por teclado).
- **`EXPO_PACKAGER_PROXY_URL`**: hace que el manifest anuncie las URLs del túnel (ngrok) en vez de localhost.
- **Intersticial de ngrok-free**: Expo Go usa cliente nativo (okhttp/CFNetwork), no navegador,
  así que NO recibe la página de advertencia de ngrok. No hay que hacer nada.
- **Plan pago de ngrok**: si lo tuvieras, `npx expo start --tunnel` andaría directo y daría `exp://....exp.direct`.

## Para frenar todo
```bash
pkill -f "expo start"; pkill -f "/tmp/ngrok"
```
