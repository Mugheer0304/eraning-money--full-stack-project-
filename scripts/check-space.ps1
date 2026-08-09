$p = 'C:/Users/Tahir Manzoor/Downloads/free-priject'
function Get-Size([string]$path) {
  if (Test-Path $path) {
    $s = (Get-ChildItem $path -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    return ('{0}: {1:N0} MB' -f $path, ($s / 1MB))
  }
  return "$path : (not found)"
}

foreach ($d in @('client', 'server', 'client/node_modules', 'server/node_modules', 'client/dist')) {
  Get-Size "$p/$d"
}

# npm cache
$npmCache = "$env:LOCALAPPDATA/npm-cache"
if (Test-Path $npmCache) {
  $s = (Get-ChildItem $npmCache -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
  'npm-cache: {0:N0} MB' -f ($s / 1MB)
} else {
  'npm-cache: (not found)'
}
