@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "SHIXU_IMAGE=shixu:local"
set "SHIXU_BIND=127.0.0.1"
set "SHIXU_PORT=5173"
docker compose version || goto :fail
docker info >nul || goto :fail
echo Checking the offline image...
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $hash=(Get-FileHash -LiteralPath 'shixu-linux-amd64.tar.gz' -Algorithm SHA256).Hash; if ($hash -ne (Get-Content -LiteralPath 'SHA256SUMS' -First 1).Substring(0,64)) { throw 'Image checksum mismatch' }" || goto :fail
docker load --input shixu-linux-amd64.tar.gz || goto :fail
docker compose -p shixu-local -f compose.yaml up -d --wait --wait-timeout 90 --no-build --pull never || goto :fail
start "" "http://127.0.0.1:5173/"
popd
exit /b 0

:fail
echo Start failed. Check Docker Desktop, Linux containers, the extracted files and port 5173.
popd
pause
exit /b 1
