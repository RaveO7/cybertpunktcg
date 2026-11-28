@echo off
rem Lance chaque jour par le Planificateur de taches Windows (tache "CyberpunkTCG - Import prix").
rem Base locale seulement : prix, puis tournois officiels (le db push de import:prices cree leurs tables).
cd /d "%~dp0.."
if not exist data mkdir data
echo ===== %date% %time% ===== >> data\import-prices.log
call npm run import:prices >> data\import-prices.log 2>&1
call npm run import:official-events >> data\import-prices.log 2>&1
