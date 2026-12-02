param(
  [int]$Port = 4000
)

$env:LAPTOP_SERVER_PORT = $Port
Set-Location $PSScriptRoot
node .\server.cjs
