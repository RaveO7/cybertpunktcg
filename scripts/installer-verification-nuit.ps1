# Tâche planifiée Windows : vérification complète de origin/main chaque jour à 6 h (scripts/verification-nuit.mjs).
#   powershell -ExecutionPolicy Bypass -File scripts\installer-verification-nuit.ps1                 installe (ou remplace) la tâche
#   powershell -ExecutionPolicy Bypass -File scripts\installer-verification-nuit.ps1 -Desinstaller   supprime la tâche
# Utilisateur courant, session ouverte requise (pas de mot de passe stocké). Journal : %TEMP%\verification-nuit\<date>.log
param(
  [switch]$Desinstaller,
  [string]$Heure = "06:00"
)

$ErrorActionPreference = "Stop"
$nom = "VerificationNuit-cybertpunktcg"

if ($Desinstaller) {
  if (Get-ScheduledTask -TaskName $nom -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $nom -Confirm:$false
    Write-Host "Tâche $nom supprimée."
  } else {
    Write-Host "Tâche $nom absente : rien à supprimer."
  }
  exit 0
}

$racine = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$node = (Get-Command node -ErrorAction Stop).Source
if (-not (Test-Path (Join-Path $racine "scripts\verification-nuit.mjs"))) {
  throw "scripts\verification-nuit.mjs introuvable dans $racine : fusionner d'abord la branche qui l'ajoute."
}

$action = New-ScheduledTaskAction -Execute $node -Argument "scripts\verification-nuit.mjs" -WorkingDirectory $racine
$declencheur = New-ScheduledTaskTrigger -Daily -At $Heure
# Rattrapage si la machine était éteinte à l'heure prévue, jusqu'à 3 h de vérification, aussi sur batterie.
$reglages = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 3) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $nom -Action $action -Trigger $declencheur -Settings $reglages -Principal $principal -Force | Out-Null
Write-Host "Tâche $nom installée : chaque jour à $Heure, dossier $racine."
Write-Host "Essai immédiat : Start-ScheduledTask -TaskName $nom"
