#!/bin/sh
# Inicia o app, se ainda não estiver rodando, e abre no navegador.
cd "$(dirname "$(readlink -f "$0")")" || exit 1
porta="${CONCURSOS_PORTA:-4321}"
url="http://localhost:$porta"
versao="$(sed -n "s/.*VERSAO = '\(.*\)'.*/\1/p" publico/versao.js)"
saude() { curl -fs --max-time 2 "http://127.0.0.1:$porta/api/saude" 2>/dev/null; }
app_no_ar() { saude | grep -q '"app":"concursos"'; }
no_ar() { saude | grep -qF "\"versao\":\"$versao\""; }

# Depois de uma atualização, encerra a versão antiga antes de abrir a nova.
if app_no_ar && ! no_ar; then
  curl -fs -X POST -H 'X-App: concursos' "http://127.0.0.1:$porta/api/encerrar" >/dev/null
  espera=0
  while app_no_ar && [ "$espera" -lt 50 ]; do espera=$((espera + 1)); sleep 0.1; done
fi

if ! no_ar; then
  mkdir -p dados
  setsid nohup node --disable-warning=ExperimentalWarning servidor.js >dados/servidor.log 2>&1 </dev/null &
  tentativas=0
  until no_ar; do
    tentativas=$((tentativas + 1))
    if [ "$tentativas" -ge 50 ]; then
      mensagem="O app não iniciou. Veja $PWD/dados/servidor.log"
      echo "$mensagem" >&2
      command -v notify-send >/dev/null && notify-send "Concursos" "$mensagem"
      exit 1
    fi
    sleep 0.1
  done
fi
[ "$1" = "--sem-navegador" ] || xdg-open "$url"
