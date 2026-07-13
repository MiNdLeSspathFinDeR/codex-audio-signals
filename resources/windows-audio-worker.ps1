param(
    [Parameter(Mandatory = $true)]
    [string]$SoundDirectory
)

$ErrorActionPreference = 'Stop'
$players = @{}
$createdNew = $false
$mutex = $null

function Write-WorkerMessage {
    param([hashtable]$Message)
    [Console]::Out.WriteLine(($Message | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
}

function Load-Sounds {
    $loaded = @{}
    foreach ($kind in @('reasoning', 'block', 'turn')) {
        $soundPath = Join-Path $SoundDirectory ($kind + '.wav')
        if (-not (Test-Path -LiteralPath $soundPath -PathType Leaf)) {
            throw "Missing WAV file for $kind."
        }
        $player = New-Object System.Media.SoundPlayer
        $player.SoundLocation = $soundPath
        $player.Load()
        $loaded[$kind] = $player
    }
    $script:players = $loaded
}

try {
    $mutex = New-Object System.Threading.Mutex($true, 'Local\CodexAudioSignalsWorker', [ref]$createdNew)
    if (-not $createdNew) {
        Write-WorkerMessage @{ type = 'busy' }
        exit 2
    }
    Load-Sounds
    Write-WorkerMessage @{ type = 'ready' }
    while ($null -ne ($line = [Console]::In.ReadLine())) {
        $command = $line.Trim()
        if ($command -in @('reasoning', 'block', 'turn')) {
            $players[$command].PlaySync()
            Write-WorkerMessage @{ type = 'played'; kind = $command }
            continue
        }
        if ($command -eq 'reload') {
            Load-Sounds
            Write-WorkerMessage @{ type = 'reloaded' }
            continue
        }
        if ($command -eq 'shutdown') {
            Write-WorkerMessage @{ type = 'shutdown' }
            break
        }
        Write-WorkerMessage @{ type = 'error'; code = 'unknown-command' }
    }
}
catch {
    Write-WorkerMessage @{ type = 'error'; code = 'worker-failure' }
    exit 1
}
finally {
    if ($createdNew -and $null -ne $mutex) {
        try { $mutex.ReleaseMutex() } catch {}
    }
    if ($null -ne $mutex) {
        $mutex.Dispose()
    }
}
