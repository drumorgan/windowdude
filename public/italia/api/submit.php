<?php
// Giro Vagabondo (/italia/) form handler: Host Me, Suggest a Stop, Follow, Unsubscribe.
//
// For every valid submission it:
//   1. appends one line of JSON to a PRIVATE file OUTSIDE the website folder
//      (the parent of public_html, e.g. /home/<you>/giro-private/host.jsonl).
//      Nothing in there can be opened from a browser. View it in cPanel → File Manager.
//   2. emails it to NOTIFY_TO, with Reply-To set to the sender when they gave an email.
// It reports success only if at least one of those worked, and never claims to
// have emailed the visitor (it doesn't).
//
// Spam protection: hidden honeypot field, minimum time on the page, per-IP
// hourly limit, strict validation and length limits.

declare(strict_types=1);

// Works on PHP 7.4+ (no PHP 8-only functions)
function has(string $hay, string $needle): bool { return strpos($hay, $needle) !== false; }
function starts(string $hay, string $needle): bool { return strncmp($hay, $needle, strlen($needle)) === 0; }
function cut(string $s, int $max): string { return function_exists('mb_substr') ? mb_substr($s, 0, $max) : substr($s, 0, $max); }

const NOTIFY_TO   = 'drumorgan@gmail.com';
// Sender must be a domain whose SPF authorizes this InMotion server. windowdude.com's
// SPF allows only Microsoft 365 (-all), so its mail was silently dropped.
// yoinkadventures.com's SPF includes this server + relay.mailchannels.net, and the
// envelope (-f) matches the From domain, so strict DMARC alignment passes.
const MAIL_FROM   = 'giro@yoinkadventures.com';
const MAX_PER_HOUR = 8;                        // submissions per IP per hour
const MIN_SECONDS = 3;                         // faster than this = a bot

const REGIONS = ['Abruzzo','Basilicata','Calabria','Campania','Emilia-Romagna','Friuli-Venezia Giulia','Lazio','Liguria','Lombardia','Marche','Molise','Piemonte','Puglia','Sardegna','Sicilia','Toscana','Trentino-Alto Adige','Umbria',"Valle d'Aosta",'Veneto'];
const OFFERS  = ['bedroom','couch','dinner','coffee','tour','ride','tips'];
const SUGGEST = ['town','road','restaurant','dish','coffee','gelato','landmark','beach','festival','gem'];

$wantsJson = has($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json');

function respond(int $code, array $body): void {
    global $wantsJson;
    http_response_code($code);
    header('Cache-Control: no-store');
    header('X-Robots-Tag: noindex');
    if ($wantsJson) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($body, JSON_UNESCAPED_UNICODE);
    } else {
        // Browsers without JavaScript get a plain page
        header('Content-Type: text/html; charset=utf-8');
        $ok = !empty($body['ok']);
        $msg = $ok ? 'Grazie! Your message reached Dru. / Il tuo messaggio è arrivato.'
                   : 'Sorry, something was wrong with the form. Please go back and check it. / Qualcosa non va: torna indietro e controlla il modulo.';
        echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">'
           . '<title>Giro Vagabondo</title><body style="font:18px/1.6 system-ui;max-width:36rem;margin:15vh auto;padding:0 20px;background:#f6eedf;color:#2a2420">'
           . '<p>' . htmlspecialchars($msg) . '</p><p><a href="/italia/">← Giro Vagabondo</a></p>';
    }
    exit;
}

/** Folder for private data: outside the web root if possible, else a locked folder here. */
function privateDir(): string {
    $outside = dirname(rtrim($_SERVER['DOCUMENT_ROOT'] ?? __DIR__, '/')) . '/giro-private';
    foreach ([$outside, __DIR__ . '/private'] as $dir) {
        if (is_dir($dir) || @mkdir($dir, 0700, true)) {
            if (is_writable($dir)) {
                if (starts($dir, __DIR__)) {
                    @file_put_contents($dir . '/.htaccess', "Require all denied\n");
                }
                return $dir;
            }
        }
    }
    return '';
}

function clean(string $key, int $max): string {
    $v = $_POST[$key] ?? '';
    if (!is_string($v)) return '';
    $v = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v) ?? '');
    return cut($v, $max);
}
function oneLine(string $s): string { return trim(preg_replace('/[\r\n]+/', ' ', $s) ?? ''); }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') respond(405, ['ok' => false, 'error' => 'method']);

$form = clean('form', 20);
$lang = clean('lang', 2) === 'it' ? 'it' : 'en';

// --- Spam checks: bots get a fake "ok" so they learn nothing --------------
if (clean('website', 200) !== '') respond(200, ['ok' => true]);
$t = clean('t', 10);
if ($t !== '' && ctype_digit($t) && (int)$t < MIN_SECONDS) respond(200, ['ok' => true]);

$dir = privateDir();
$ip  = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
if ($dir !== '') {
    $rateFile = $dir . '/rate.json';
    $now = time();
    $rates = is_file($rateFile) ? (json_decode((string)@file_get_contents($rateFile), true) ?: []) : [];
    $key = hash('sha256', $ip . '|giro');                     // store a hash, not the IP
    $rates = array_filter($rates, fn($ts) => is_array($ts) && count($ts) > 0);
    $mine = array_values(array_filter($rates[$key] ?? [], fn($ts) => $ts > $now - 3600));
    if (count($mine) >= MAX_PER_HOUR) respond(429, ['ok' => false, 'error' => 'rate']);
    $mine[] = $now;
    $rates[$key] = $mine;
    foreach ($rates as $k => $ts) { if (max($ts) < $now - 3600) unset($rates[$k]); }
    @file_put_contents($rateFile, json_encode($rates), LOCK_EX);
}

// --- Validation per form ----------------------------------------------------
$bad = [];
$email = clean('email', 200);
$emailOk = $email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) && !preg_match('/[\r\n]/', $email);

switch ($form) {
    case 'host':
        $data = [
            'name'    => oneLine(clean('name', 100)),
            'email'   => $email,
            'town'    => oneLine(clean('town', 100)),
            'region'  => clean('region', 40),
            'offers'  => array_values(array_intersect(OFFERS, array_map('strval', (array)($_POST['offers'] ?? [])))),
            'dates'   => oneLine(clean('dates', 200)),
            'nights'  => clean('nights', 3),
            'wifi'    => clean('wifi', 10),
            'parking' => clean('parking', 12),
            'message' => clean('message', 2000),
            'consent' => clean('consent', 3) === 'yes',
        ];
        if ($data['name'] === '') $bad[] = 'name';
        if (!$emailOk) $bad[] = 'email';
        if ($data['town'] === '') $bad[] = 'town';
        if (!in_array($data['region'], REGIONS, true)) $bad[] = 'region';
        if (!$data['offers']) $bad[] = 'offers';
        if ($data['nights'] !== '' && (!ctype_digit($data['nights']) || (int)$data['nights'] > 14)) $bad[] = 'nights';
        if (!in_array($data['wifi'], ['', 'yes', 'no', 'unsure'], true)) $bad[] = 'wifi';
        if (!in_array($data['parking'], ['', 'garage', 'courtyard', 'street', 'unsure'], true)) $bad[] = 'parking';
        if (!$data['consent']) $bad[] = 'consent';
        $subject = "Host offer: {$data['name']}, {$data['town']} ({$data['region']})";
        break;

    case 'suggest':
        $maps = clean('maps', 500);
        $data = [
            'place'       => oneLine(clean('place', 150)),
            'location'    => oneLine(clean('location', 150)),
            'region'      => clean('region', 40),
            'category'    => clean('category', 20),
            'stop'        => preg_replace('/[^a-z0-9-]/', '', clean('stop', 60)),
            'description' => clean('description', 2000),
            'maps'        => $maps,
            'name'        => oneLine(clean('name', 100)),
            'email'       => $email,
            'credit_ok'   => clean('credit', 3) === 'yes',
        ];
        if ($data['place'] === '') $bad[] = 'place';
        if ($data['location'] === '') $bad[] = 'location';
        if ($data['region'] !== '' && !in_array($data['region'], REGIONS, true)) $bad[] = 'region';
        if (!in_array($data['category'], SUGGEST, true)) $bad[] = 'category';
        if ($data['description'] === '') $bad[] = 'description';
        if ($data['name'] === '') $bad[] = 'name';
        if ($email !== '' && !$emailOk) $bad[] = 'email';
        if ($maps !== '') {
            $host = strtolower((string)parse_url($maps, PHP_URL_HOST));
            $okHost = preg_match('/(^|\.)(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl)$/', $host);
            if (!starts($maps, 'https://') || !$okHost) $bad[] = 'maps';
        }
        $subject = "Suggestion: {$data['place']} ({$data['location']})";
        break;

    case 'follow':
        $data = [
            'email'   => $email,
            'name'    => oneLine(clean('name', 100)),
            'pref'    => in_array(clean('pref', 4), ['en', 'it', 'both'], true) ? clean('pref', 4) : 'en',
            'consent' => clean('consent', 3) === 'yes',
        ];
        if (!$emailOk) $bad[] = 'email';
        if (!$data['consent']) $bad[] = 'consent';
        $subject = "New follower: {$email}";
        break;

    case 'unsubscribe':
        $data = ['email' => $email, 'delete_all' => clean('delete_all', 3) === 'yes'];
        if (!$emailOk) $bad[] = 'email';
        $subject = ($data['delete_all'] ? 'DELETE ALL DATA + UNSUBSCRIBE: ' : 'UNSUBSCRIBE: ') . $email;
        break;

    default:
        respond(400, ['ok' => false, 'error' => 'form']);
}

if ($bad) respond(422, ['ok' => false, 'error' => 'validation', 'fields' => $bad]);

$record = ['form' => $form, 'received' => gmdate('c'), 'lang' => $lang] + $data;

// --- 1. Private backup -------------------------------------------------------
$stored = false;
if ($dir !== '') {
    $stored = @file_put_contents($dir . "/{$form}.jsonl", json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX) !== false;
}

// --- 2. Email to Dru ---------------------------------------------------------
$lines = [];
foreach ($record as $k => $v) {
    if (is_bool($v)) $v = $v ? 'yes' : 'no';
    if (is_array($v)) $v = implode(', ', $v);
    $lines[] = str_pad($k . ':', 13) . (has((string)$v, "\n") ? "\n" . $v : $v);
}
$body = implode("\n", $lines) . "\n\n— Sent from windowdude.com/italia/ (backup saved on server: " . ($stored ? 'yes' : 'NO') . ")\n";
$headers = [
    'From: Giro Vagabondo <' . MAIL_FROM . '>',
    'Content-Type: text/plain; charset=UTF-8',
    'X-Mailer: giro-vagabondo',
];
if ($emailOk) $headers[] = 'Reply-To: ' . $email;
$emailed = @mail(
    NOTIFY_TO,
    '=?UTF-8?B?' . base64_encode('[Giro] ' . oneLine($subject)) . '?=',
    $body,
    implode("\r\n", $headers),
    '-f' . MAIL_FROM
);

if (!$stored && !$emailed) {
    respond(500, ['ok' => false, 'error' => 'server', 'detail' => 'Could not save or email the submission (private folder ' . ($dir === '' ? 'not writable' : 'write failed') . ', mail() failed).']);
}
respond(200, ['ok' => true, 'stored' => $stored, 'emailed' => $emailed]);
