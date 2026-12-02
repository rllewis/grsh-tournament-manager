<?php
/**
 * GRSH Public Counter — public, aggregate-only division spot counter.
 *
 * GET /wp-json/grsh/v1/division-counts   → { divisions, subs_total, week_paid, html, updated }
 * Shortcode: [grsh_division_counter player_url="/2027-registration/" team_url="/your-team-page/" sub_url=""]
 *
 * Privacy: returns only division key/label, filled, capacity, spots_left, status, a pool-wide
 * sub total and a 7-day registration count. No names, emails, IDs or payment data.
 *
 * Counting rules:
 *  - Player divisions: registrations with payment_status = 'paid' and player_type = 'primary',
 *    against draft teams x max roster (draft spots only, same as the admin capacity grid).
 *  - Team divisions (Settings format = 'teams'): full_team rows with deposit_paid_at set,
 *    against the registered-team slots from Settings.
 *  - Sub pool: player_type = 'sub' registrations this season (subs do not pay; the field mapper
 *    stores them as payment_status = 'waived', so 'paid' or 'waived' both count), one pool-wide total
 *    (shown only at SUB_POOL_FLOOR or more).
 *  - Recent activity: paid registrations in the last 7 days (shown only at WEEK_FLOOR or more).
 *  - Status: open below 80%, filling_fast at 80% or more, full at 100%.
 *
 * Buttons: each tile links to the right registration page with ?grsh_div=<key>; sub links add
 * &grsh_type=sub. A small script on the registration page preselects those answers on the form
 * when it can find them; if it can't, the visitor simply picks them (nothing breaks).
 *
 * Caching: short server-side transient. The REST response is sent no-store so WP-Optimize /
 * SuperCacher never serve a stale copy; the shortcode refreshes itself on page load.
 */

if ( ! defined( 'ABSPATH' ) ) { exit; }

class GRSH_Public_Counter {

    const TRANSIENT        = 'grsh_division_counts_v2';
    const TTL              = 120;
    const FILLING_FAST_PCT = 80;
    const SUB_POOL_FLOOR   = 10;
    const WEEK_FLOOR       = 3;

    private static bool $script_printed = false;

    public static function register_hooks(): void {
        add_action( 'rest_api_init', [ __CLASS__, 'register_routes' ] );
        add_shortcode( 'grsh_division_counter', [ __CLASS__, 'shortcode' ] );
        add_action( 'wp_footer', [ __CLASS__, 'print_prefill_script' ], 99 );
        add_action( 'update_option_' . GRSH_Settings::OPTION_KEY, [ __CLASS__, 'flush' ] );
        add_action( 'grsh_division_counts_flush', [ __CLASS__, 'flush' ] );
    }

    public static function flush(): void {
        delete_transient( self::TRANSIENT );
    }

    public static function register_routes(): void {
        register_rest_route( 'grsh/v1', '/division-counts', [
            'methods'             => WP_REST_Server::READABLE,
            'callback'            => [ __CLASS__, 'rest_counts' ],
            'permission_callback' => '__return_true',
        ] );
    }

    public static function rest_counts( WP_REST_Request $request ): WP_REST_Response {
        $data = self::get_data();
        $urls = [
            'player' => self::safe_url( (string) $request->get_param( 'player_url' ) ),
            'team'   => self::safe_url( (string) $request->get_param( 'team_url' ) ),
            'sub'    => self::safe_url( (string) $request->get_param( 'sub_url' ) ),
        ];
        $res = new WP_REST_Response( [
            'divisions'  => $data['divisions'],
            'subs_total' => $data['subs_total'],
            'week_paid'  => $data['week_paid'],
            'html'       => self::render( $data, $urls ),
            'updated'    => $data['updated'],
        ], 200 );
        $res->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0' );
        return $res;
    }

    /** Only same-site links are accepted, so a crafted request can't inject an outside link. */
    private static function safe_url( string $u ): string {
        $u = trim( $u );
        if ( $u === '' ) { return ''; }
        if ( $u[0] === '/' && substr( $u, 0, 2 ) !== '//' ) {
            return esc_url_raw( home_url( $u ) );
        }
        $host = wp_parse_url( $u, PHP_URL_HOST );
        $mine = wp_parse_url( home_url(), PHP_URL_HOST );
        if ( $host && $mine && strtolower( (string) $host ) === strtolower( (string) $mine ) ) {
            return esc_url_raw( $u );
        }
        return '';
    }

    /** Aggregate counts per enabled division. Cached for TTL seconds. */
    public static function get_data(): array {
        $cached = get_transient( self::TRANSIENT );
        if ( is_array( $cached ) && isset( $cached['divisions'] ) ) {
            return $cached;
        }

        global $wpdb;
        $p         = $wpdb->prefix;
        $season_id = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT id FROM {$p}grsh_seasons WHERE season_year = %d LIMIT 1",
            GRSH_Sync_Engine::SEASON
        ) );
        if ( ! $season_id ) { $season_id = 1; }

        $reg_rows = $wpdb->get_results( $wpdb->prepare(
            "SELECT division_requested AS k, player_type AS t, COUNT(*) AS n
               FROM {$p}grsh_registrations
              WHERE season_id = %d
                AND ( payment_status = 'paid' OR ( player_type = 'sub' AND payment_status = 'waived' ) )
              GROUP BY division_requested, player_type",
            $season_id
        ), ARRAY_A ) ?: [];
        $paid       = [];
        $subs_total = 0;
        foreach ( $reg_rows as $r ) {
            if ( $r['t'] === 'sub' ) { $subs_total += (int) $r['n']; }
            else                     { $paid[ $r['k'] ] = (int) $r['n']; }
        }

        $team_rows = $wpdb->get_results( $wpdb->prepare(
            "SELECT division AS k, COUNT(*) AS n
               FROM {$p}grsh_teams
              WHERE season_id = %d AND team_type = 'full_team' AND deposit_paid_at IS NOT NULL
              GROUP BY division",
            $season_id
        ), ARRAY_A ) ?: [];
        $teams_paid = [];
        foreach ( $team_rows as $r ) { $teams_paid[ $r['k'] ] = (int) $r['n']; }

        $week_paid = (int) $wpdb->get_var( $wpdb->prepare(
            "SELECT COUNT(*) FROM {$p}grsh_registrations
              WHERE season_id = %d AND payment_status = 'paid'
                AND COALESCE(payment_date, created_at) >= DATE_SUB(NOW(), INTERVAL 7 DAY)",
            $season_id
        ) );

        $out = [];
        foreach ( GRSH_Settings::get_active_divisions() as $d ) {
            $d   = GRSH_Settings::fill_division( $d );
            $key = (string) $d['key'];
            list( $draft_teams, $reg_teams ) = GRSH_Settings::slots( $d );

            if ( $d['format'] === 'teams' ) {
                $kind   = 'teams';
                $cap    = (int) $reg_teams;
                $filled = $teams_paid[ $key ] ?? 0;
            } else {
                $kind   = 'players';
                $cap    = (int) $draft_teams * (int) $d['max_roster'];
                $filled = $paid[ $key ] ?? 0;
            }
            if ( $cap <= 0 ) { continue; }

            $pct    = ( $filled / $cap ) * 100;
            $status = $filled >= $cap ? 'full' : ( $pct >= self::FILLING_FAST_PCT ? 'filling_fast' : 'open' );

            $out[] = [
                'key'        => $key,
                'label'      => (string) $d['label'],
                'kind'       => $kind,
                'filled'     => $filled,
                'capacity'   => $cap,
                'spots_left' => max( 0, $cap - $filled ),
                'status'     => $status,
            ];
        }

        $data = [
            'divisions'  => $out,
            'subs_total' => $subs_total,
            'week_paid'  => $week_paid,
            'updated'    => gmdate( 'c' ),
        ];
        set_transient( self::TRANSIENT, $data, self::TTL );
        return $data;
    }

    /** Tile markup (also returned by the REST route so the page can refresh itself). */
    public static function render( array $data, array $urls = [] ): string {
        $divisions = $data['divisions'] ?? [];
        if ( ! $divisions ) { return ''; }

        $player_url = $urls['player'] ?? '';
        $team_url   = $urls['team']   ?? '';
        $sub_url    = ( $urls['sub'] ?? '' ) !== '' ? $urls['sub'] : $player_url;

        $labels = [ 'open' => 'Open', 'filling_fast' => 'Filling fast', 'full' => 'Full' ];
        $h = '<div class="grsh-counter" role="list">';
        foreach ( $divisions as $d ) {
            $st   = $d['status'];
            $unit = $d['kind'] === 'teams' ? 'team spots left' : 'spots left';
            $h   .= '<div class="grsh-counter__tile grsh-counter__tile--' . esc_attr( $st ) . '" role="listitem">';
            $h   .= '<span class="grsh-counter__label">' . esc_html( $d['label'] ) . '</span>';
            if ( $st === 'full' ) {
                $h .= '<strong class="grsh-counter__num">Full</strong>';
                $h .= '<span class="grsh-counter__unit">Subs are welcome</span>';
            } else {
                $h .= '<strong class="grsh-counter__num">' . (int) $d['spots_left'] . '</strong>';
                $h .= '<span class="grsh-counter__unit">' . esc_html( $unit ) . '</span>';
            }
            $h .= '<span class="grsh-counter__pill">' . esc_html( $labels[ $st ] ?? '' ) . '</span>';

            $btn = '';
            if ( $st === 'full' && $sub_url !== '' ) {
                $btn = '<a class="grsh-counter__btn" href="' . esc_url( add_query_arg( [ 'grsh_div' => $d['key'], 'grsh_type' => 'sub' ], $sub_url ) ) . '">Sign up as a Sub</a>';
            } elseif ( $st !== 'full' && $d['kind'] === 'teams' && $team_url !== '' ) {
                $btn = '<a class="grsh-counter__btn" href="' . esc_url( add_query_arg( 'grsh_div', $d['key'], $team_url ) ) . '">Register a Team</a>';
            } elseif ( $st !== 'full' && $d['kind'] === 'players' && $player_url !== '' ) {
                $btn = '<a class="grsh-counter__btn" href="' . esc_url( add_query_arg( 'grsh_div', $d['key'], $player_url ) ) . '">Sign up as a Player</a>';
            }
            $h .= $btn . '</div>';
        }
        $h .= '</div>';

        $meta = [];
        if ( (int) ( $data['week_paid'] ?? 0 ) >= self::WEEK_FLOOR ) {
            $meta[] = esc_html( sprintf( '%d registrations this week', (int) $data['week_paid'] ) );
        }
        if ( (int) ( $data['subs_total'] ?? 0 ) >= self::SUB_POOL_FLOOR ) {
            $meta[] = esc_html( sprintf( '%d subs signed up for 2027', (int) $data['subs_total'] ) );
        }
        if ( $sub_url !== '' ) {
            $meta[] = 'Can\'t make every game? <a href="' . esc_url( add_query_arg( 'grsh_type', 'sub', $sub_url ) ) . '">Sign up as a sub</a>';
        }
        if ( $meta ) {
            $h .= '<p class="grsh-counter__meta">' . implode( ' &middot; ', $meta ) . '</p>';
        }
        return $h;
    }

    public static function shortcode( $atts = [] ): string {
        $a = shortcode_atts( [
            'player_url' => '/2027-registration/',
            'team_url'   => '',
            'sub_url'    => '',
        ], (array) $atts, 'grsh_division_counter' );

        $urls = [
            'player' => self::safe_url( (string) $a['player_url'] ),
            'team'   => self::safe_url( (string) $a['team_url'] ),
            'sub'    => self::safe_url( (string) $a['sub_url'] ),
        ];
        $data = self::get_data();
        $url  = esc_url( add_query_arg( [
            'player_url' => rawurlencode( $urls['player'] ),
            'team_url'   => rawurlencode( $urls['team'] ),
            'sub_url'    => rawurlencode( $urls['sub'] ),
        ], rest_url( 'grsh/v1/division-counts' ) ) );

        $out  = self::styles();
        $out .= '<div class="grsh-counter-wrap" data-url="' . $url . '">' . self::render( $data, $urls ) . '</div>';
        if ( ! self::$script_printed ) {
            self::$script_printed = true;
            $out .= '<script>(function(){var w=document.querySelectorAll(".grsh-counter-wrap[data-url]");'
                . 'for(var i=0;i<w.length;i++){(function(el){fetch(el.getAttribute("data-url"),{credentials:"omit",cache:"no-store"})'
                . '.then(function(r){return r.ok?r.json():null;})'
                . '.then(function(j){if(j&&typeof j.html==="string"&&j.html!==""){el.innerHTML=j.html;}})'
                . '.catch(function(){});})(w[i]);}})();</script>';
        }
        return $out;
    }

    /** Preselects division / sub on the registration form when the visitor arrives from a tile button. */
    public static function print_prefill_script(): void {
        if ( is_admin() || ( ! isset( $_GET['grsh_div'] ) && ! isset( $_GET['grsh_type'] ) ) ) { return; }
        echo '<script>' . <<<'JS'
(function(){
  var q=new URLSearchParams(window.location.search);
  var div=q.get("grsh_div"), type=q.get("grsh_type");
  var words={gold_open:"gold open","45a":"45a",senior_b:"senior b",senior_c:"senior c",womens:"women"};
  function norm(s){return (s||"").toLowerCase().replace(/\s+/g," ").trim();}
  function fire(el){
    try{ if(window.jQuery){ window.jQuery(el).trigger("change"); return; } }catch(e){}
    el.dispatchEvent(new Event("change",{bubbles:true}));
  }
  function pick(fieldNum, test){
    var form=document.querySelector("#wpforms-form-5047")||document.querySelector("#wpforms-form-5210");
    if(!form) return false;
    var box=form.querySelector('[id$="-field_'+fieldNum+'-container"]');
    if(!box) return false;
    var sel=box.querySelector("select");
    if(sel){
      for(var i=0;i<sel.options.length;i++){
        if(test(norm(sel.options[i].text))){ sel.selectedIndex=i; fire(sel); return true; }
      }
      return false;
    }
    var radios=box.querySelectorAll('input[type="radio"]');
    for(var j=0;j<radios.length;j++){
      var lab=box.querySelector('label[for="'+radios[j].id+'"]');
      if(lab && test(norm(lab.textContent))){ radios[j].checked=true; fire(radios[j]); return true; }
    }
    return false;
  }
  function openChoice(){
    var h=window.location.hash;
    if(h!=="#player" && h!=="#team") return;
    var a=document.querySelector('a[href="'+h+'"]')||document.querySelector('a[href$="'+h+'"]');
    if(a && !a.closest("form")){ a.click(); }
  }
  function run(){
    openChoice();
    setTimeout(function(){
      if(window.location.hash==="#team") return;
      if(type==="sub"){ pick("84", function(t){return t.indexOf("sub")!==-1;}); }
      if(div && words[div]){ pick("57", function(t){return t.indexOf(words[div])!==-1;}); }
    }, 300);
  }
  var started=false;
  function once(){ if(started) return; started=true; run(); }
  if(document.readyState==="complete"){ setTimeout(once, 400); }
  else { window.addEventListener("load", function(){ setTimeout(once, 400); }); }
})();
JS
        . '</script>';
    }

    private static function styles(): string {
        static $done = false;
        if ( $done ) { return ''; }
        $done = true;
        return '<style>'
            . '.grsh-counter-wrap{--grsh-navy:#21246b;--grsh-navy-deep:#151946;--grsh-gold:#fcb819;--grsh-ice:#ffffff}'
            . '.grsh-counter{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:14px;margin:0;font-family:inherit}'
            . '.grsh-counter__tile{position:relative;display:flex;flex-direction:column;gap:2px;padding:18px 16px 16px;border-radius:14px;background:var(--grsh-navy);color:var(--grsh-ice);border-top:4px solid var(--grsh-gold)}'
            . '.grsh-counter__label{min-height:2.7em;font-size:14px;line-height:1.3;letter-spacing:.04em;text-transform:uppercase;color:rgba(255,255,255,.78)}'
            . '.grsh-counter__num{font-size:36px;line-height:1.15;font-weight:700;color:var(--grsh-gold)}'
            . '.grsh-counter__unit{font-size:13px;color:rgba(255,255,255,.85)}'
            . '.grsh-counter__unit:nth-of-type(2){margin-bottom:12px}'
            . '.grsh-counter__pill{align-self:flex-start;margin-top:auto;padding:3px 12px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.03em}'
            . '.grsh-counter__tile--open .grsh-counter__pill{background:rgba(255,255,255,.16);color:#fff}'
            . '.grsh-counter__tile--filling_fast .grsh-counter__pill{background:var(--grsh-gold);color:var(--grsh-navy-deep)}'
            . '.grsh-counter__tile--full{background:var(--grsh-navy-deep)}'
            . '.grsh-counter__tile--full .grsh-counter__num{color:#fff}'
            . '.grsh-counter__tile--full .grsh-counter__pill{background:#fff;color:#a32d2d}'
            . '.grsh-counter__btn{display:block;margin-top:14px;padding:9px 12px;border-radius:999px;background:var(--grsh-gold);color:var(--grsh-navy-deep)!important;font-size:13px;font-weight:700;text-align:center;text-decoration:none!important}'
            . '.grsh-counter__btn:hover,.grsh-counter__btn:focus{background:#fff}'
            . '.grsh-counter__tile--full .grsh-counter__btn{background:transparent;border:1.5px solid #fff;color:#fff!important}'
            . '.grsh-counter__tile--full .grsh-counter__btn:hover,.grsh-counter__tile--full .grsh-counter__btn:focus{background:var(--grsh-gold);border-color:var(--grsh-gold);color:var(--grsh-navy-deep)!important}'
            . '.grsh-counter__meta{margin:16px 0 0;font-size:14px;text-align:center;color:var(--grsh-navy)}'
            . '.grsh-counter__meta a{color:var(--grsh-navy);font-weight:700;text-decoration:underline}'
            . '</style>';
    }
}
