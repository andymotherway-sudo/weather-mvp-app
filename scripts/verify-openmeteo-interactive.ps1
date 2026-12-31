$ErrorActionPreference = 'Stop'
# Process-only credential, hidden input, no file writes or Wrangler secret changes.
$secureKey = Read-Host 'Open-Meteo API key (hidden; never paste into chat)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
$previousKey = $env:OPEN_METEO_API_KEY
try {
  $env:OPEN_METEO_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  node "$PSScriptRoot/openmeteo-verify-readonly.mjs"
} finally {
  $env:OPEN_METEO_API_KEY = $previousKey
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secureKey.Dispose()
}
