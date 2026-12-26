#!/bin/sh
# Cria o atalho "Concursos" no menu de aplicativos do usuário.
pasta="$(dirname "$(readlink -f "$0")")"
destino="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$destino"
cat > "$destino/app-concursos.desktop" <<FIM
[Desktop Entry]
Type=Application
Name=Concursos
Comment=Banco de questões para concursos
Exec="$pasta/iniciar.sh"
Icon=$pasta/publico/icone.svg
Terminal=false
Categories=Education;
FIM
echo "Atalho criado em $destino/app-concursos.desktop"
