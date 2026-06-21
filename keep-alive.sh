#!/usr/bin/env bash
# Heartbeat para mantener la sesión de Replit "tibia" mientras la pestaña del navegador
# esté abierta. Hace trabajo mínimo cada 45s.
#
# LÍMITE IMPORTANTE: esto NO mantiene el repl prendido si cerrás la pestaña.
# Para eso hace falta "Always On" / Deployment de Replit (plan pago). Tu CÓDIGO igual
# está siempre a salvo (Replit lo guarda en disco + git); esto solo evita el sleep por
# inactividad durante una sesión abierta.
#
# Uso:
#   bash keep-alive.sh start    # arranca en segundo plano (idempotente)
#   bash keep-alive.sh stop     # lo detiene
#   bash keep-alive.sh status   # dice si está corriendo
#
# Sin argumentos corre en primer plano (loop), útil para depurar.

set -u
PIDFILE=/tmp/keepalive.pid
LOG=/tmp/keepalive.log
INTERVAL=45

heartbeat_loop() {
  echo "$(date -u +%FT%TZ) keep-alive iniciado (pid $$)" >> "$LOG"
  trap 'rm -f "$PIDFILE"' EXIT
  while true; do
    echo "$(date -u +%FT%TZ) heartbeat" >> "$LOG"
    # mantener tibio el api-server local si está corriendo (no falla si no está)
    curl -s -m 3 -o /dev/null http://localhost:5055/api/healthz 2>/dev/null || true
    # recortar el log para que no crezca infinito
    tail -n 200 "$LOG" > "$LOG.tmp" 2>/dev/null && mv "$LOG.tmp" "$LOG" 2>/dev/null || true
    sleep "$INTERVAL"
  done
}

is_running() {
  [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE" 2>/dev/null)" 2>/dev/null
}

case "${1:-foreground}" in
  start)
    if is_running; then
      echo "keep-alive ya está corriendo (pid $(cat "$PIDFILE"))"
      exit 0
    fi
    nohup bash "$0" _run > /dev/null 2>&1 &
    disown
    sleep 1
    if is_running; then
      echo "keep-alive arrancado (pid $(cat "$PIDFILE")). Log: $LOG"
    else
      echo "no se pudo arrancar; revisá $LOG"
      exit 1
    fi
    ;;
  _run)
    echo $$ > "$PIDFILE"
    heartbeat_loop
    ;;
  stop)
    if is_running; then
      kill "$(cat "$PIDFILE")" 2>/dev/null && echo "keep-alive detenido"
      rm -f "$PIDFILE"
    else
      echo "no estaba corriendo"
    fi
    ;;
  status)
    if is_running; then
      echo "✅ corriendo (pid $(cat "$PIDFILE")) — últimas líneas:"
      tail -n 3 "$LOG" 2>/dev/null
    else
      echo "❌ no está corriendo"
    fi
    ;;
  foreground)
    echo $$ > "$PIDFILE"
    heartbeat_loop
    ;;
  *)
    echo "uso: bash keep-alive.sh {start|stop|status}"
    exit 1
    ;;
esac
