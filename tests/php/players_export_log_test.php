<?php
// POST/GET /players/export-log: who exported or copied player contact details, and when. Usage: php players_export_log_test.php
require __DIR__ . '/harness.php';
require __DIR__ . '/../../includes/class-grsh-players-api.php';
$pass = 0; $fail = 0;
function ok( $c, $m ) { global $pass, $fail; if ( $c ) { $pass++; } else { $fail++; echo "  FAIL: $m\n"; } }
function eq( $a, $b, $m ) { ok( $a === $b, $m . ' (got ' . json_encode( $a ) . ', want ' . json_encode( $b ) . ')' ); }

$db = fresh_db( sys_get_temp_dir() . '/grsh_exlog.sqlite' );
$GLOBALS['user_can'] = true;
$post = function ( $body ) { return GRSH_Players::record_export( new WP_REST_Request( [], $body ) ); };
$rows = function () use ( $db ) { return $db->pdo->query( "SELECT * FROM wp_grsh_audit_logs ORDER BY id" )->fetchAll( PDO::FETCH_ASSOC ); };
$last = function () use ( $rows ) { $r = $rows(); return json_decode( $r[ count( $r ) - 1 ]['after_value'], true ); };

echo "1. routes and permissions\n";
GRSH_Players::register_routes();
$r = $GLOBALS['routes']['grsh/v1/players/export-log'] ?? null;
ok( is_array( $r ) && count( $r ) === 2, 'route registered with POST and GET handlers' );
eq( $r[0]['methods'], 'POST', 'first handler is POST' );
eq( $r[0]['permission_callback'], [ 'GRSH_Players', 'check_permission' ], 'POST open to committee and admins' );
eq( $r[1]['permission_callback'], [ 'GRSH_Players', 'check_admin_only' ], 'GET is administrators only' );
$GLOBALS['user_can'] = false;
ok( ! GRSH_Players::check_admin_only(), 'a non-admin cannot read the log' );
$GLOBALS['user_can'] = true;
ok( GRSH_Players::check_admin_only(), 'an admin can read the log' );

echo "2. a valid event is recorded\n";
$res = $post( [ 'kind' => 'csv_export', 'count' => 120, 'with_email' => 118, 'filters' => 'division 45A; scope returning' ] );
eq( $res->status, 200, 'accepted' );
$all = $rows();
eq( count( $all ), 1, 'one audit row written' );
eq( $all[0]['action'], 'players_csv_export', 'action name' );
eq( $all[0]['object_type'], 'players_export', 'object type' );
eq( $all[0]['user_display'], 'Test Admin', 'who did it' );
$a = json_decode( $all[0]['after_value'], true );
eq( [ $a['count'], $a['with_email'], $a['filters'] ], [ 120, 118, 'division 45A; scope returning' ], 'details stored' );
ok( strpos( $all[0]['notes'], '120 players' ) !== false, 'readable note' );

echo "3. bad input\n";
$before = count( $rows() );
eq( $post( [ 'kind' => 'delete_everything', 'count' => 1 ] )->status, 400, 'unknown kind refused' );
eq( $post( [] )->status, 400, 'empty body refused' );
eq( count( $rows() ), $before, 'nothing written for refused requests' );
$post( [ 'kind' => 'emails_copied', 'count' => 5, 'with_email' => 99 ] );
eq( $last()['with_email'], 5, 'with_email cannot exceed count' );
$post( [ 'kind' => 'emails_copied', 'count' => -4, 'with_email' => -2 ] );
eq( [ $last()['count'], $last()['with_email'] ], [ 0, 0 ], 'negative numbers become zero' );
$post( [ 'kind' => 'csv_export', 'count' => 9999999 ] );
eq( $last()['count'], 100000, 'absurd counts are capped' );
$post( [ 'kind' => 'email_draft', 'count' => 1, 'filters' => '<script>x</script>' . str_repeat( 'a', 500 ) ] );
ok( strpos( $last()['filters'], '<' ) === false, 'tags stripped from the filter summary' );
ok( strlen( $last()['filters'] ) <= 300, 'filter summary capped at 300 characters' );

echo "4. the list\n";
$db->insert( 'wp_grsh_audit_logs', [ 'season_id' => 1, 'wp_user_id' => 1, 'user_display' => 'X', 'action' => 'roster_assign', 'object_type' => 'roster', 'after_value' => '{}' ] );
$list = GRSH_Players::list_exports( new WP_REST_Request( [], null ) )->data['entries'];
eq( count( $list ), 5, 'only export events listed, not other audit rows' );
ok( $list[0]['id'] > $list[1]['id'], 'newest first' );
eq( $list[0]['kind'], 'email_draft', 'kind mapped back from the action name' );
$oldest = end( $list );
eq( $oldest['kind'], 'csv_export', 'oldest entry last' );
eq( [ $oldest['count'], $oldest['with_email'], $oldest['who'] ], [ 120, 118, 'Test Admin' ], 'fields mapped' );

echo "\n$pass passed, $fail failed\n";
exit( $fail ? 1 : 0 );
