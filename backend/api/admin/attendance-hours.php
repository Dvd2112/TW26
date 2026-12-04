<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/../../config/http.php';
require_once __DIR__ . '/../../config/auth.php';

corsHeaders();
requireCsrf();

$pdo  = getDbConnection();
$user = requirePermission('super_admin');

$method = $_SERVER['REQUEST_METHOD'];

// Carga horária fixa concedida pela organização a quem esteve no local.
const GRANTED_HOURS = 4.0;

/* ─── GET ?activity_id=N : inscritos + situação das horas ────────────────── */
if ($method === 'GET') {
    $activityId = (int) ($_GET['activity_id'] ?? 0);
    if ($activityId <= 0) {
        jsonResponse(422, false, 'Atividade inválida.');
    }

    try {
        $exists = $pdo->prepare('SELECT 1 FROM activities WHERE id = :id');
        $exists->execute([':id' => $activityId]);
        if ($exists->fetch() === false) {
            jsonResponse(404, false, 'Atividade não encontrada.');
        }

        $stmt = $pdo->prepare(
            'SELECT u.id AS user_id, u.name, u.email,
                    (att.id IS NOT NULL) AS attended,
                    att.hours_override
             FROM activity_enrollments e
             JOIN users u ON u.id = e.user_id
             LEFT JOIN activity_attendance att
                    ON att.user_id = e.user_id AND att.activity_id = e.activity_id
             WHERE e.activity_id = :aid
             ORDER BY u.name ASC'
        );
        $stmt->execute([':aid' => $activityId]);

        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['user_id']        = (int) $r['user_id'];
            $r['attended']       = (bool) $r['attended'];
            $r['hours_override'] = $r['hours_override'] !== null ? (float) $r['hours_override'] : null;
        }
        unset($r);

        jsonResponse(200, true, 'ok', ['hours' => GRANTED_HOURS, 'enrolled' => $rows]);
    } catch (Exception $e) {
        error_log('[TW26] admin/attendance-hours GET: ' . $e->getMessage());
        jsonResponse(500, false, 'Erro ao carregar os inscritos.');
    }
}

if ($method !== 'POST') {
    jsonResponse(405, false, 'Método não permitido.');
}

/* ─── POST {activity_id, user_ids[]}: dar 4h fixas ───── */
$data = json_decode((string) file_get_contents('php://input'), true);
if (json_last_error() !== JSON_ERROR_NONE || !is_array($data)) {
    jsonResponse(400, false, 'JSON inválido.');
}

$activityId = (int) ($data['activity_id'] ?? 0);
$userIds    = array_values(array_unique(array_filter(
    array_map('intval', is_array($data['user_ids'] ?? null) ? $data['user_ids'] : []),
    static fn (int $id): bool => $id > 0
)));

if ($activityId <= 0) {
    jsonResponse(422, false, 'Escolha a atividade.');
}
if ($userIds === []) {
    jsonResponse(422, false, 'Selecione ao menos um inscrito.');
}

try {
    $hours = GRANTED_HOURS;
    $exists = $pdo->prepare('SELECT 1 FROM activities WHERE id = :id');
    $exists->execute([':id' => $activityId]);
    if ($exists->fetch() === false) {
        jsonResponse(404, false, 'Atividade não encontrada.');
    }

    // Só inscritos da atividade; cria a presença se faltar e grava as horas.
    $stmt = $pdo->prepare(
        "INSERT INTO activity_attendance (user_id, activity_id, method, checked_in_by, hours_override)
         SELECT e.user_id, e.activity_id, 'manual', :by, :hours
         FROM activity_enrollments e
         WHERE e.activity_id = :aid AND e.user_id = ANY(:ids::int[])
         ON CONFLICT (user_id, activity_id) DO UPDATE SET hours_override = EXCLUDED.hours_override"
    );
    $stmt->execute([
        ':by'    => (int) $user['id'],
        ':hours' => $hours,
        ':aid'   => $activityId,
        ':ids'   => '{' . implode(',', $userIds) . '}',
    ]);
    $count = $stmt->rowCount();

    appLog('attendance.hours_grant', ['activity_id' => $activityId, 'hours' => $hours, 'count' => $count, 'by' => (int) $user['id']]);
    jsonResponse(200, true, "$count inscrito(s) receberam {$hours}h.", ['count' => $count, 'hours' => $hours]);
} catch (Exception $e) {
    error_log('[TW26] admin/attendance-hours POST: ' . $e->getMessage());
    jsonResponse(500, false, 'Erro interno ao conceder as horas.');
}
