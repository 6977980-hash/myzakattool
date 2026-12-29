<?php
/**
 * Shortcodes, assets and small content blocks.
 *
 * @package MyZakatTool
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class MYZT_Frontend {

	private static $needs_js = false;

	// 52.5 and 7.5 tola of 11.6638038 g, exactly as engine.js computes them (shown as 612.35 g and 87.48 g).
	const NISAB_SILVER_G = 612.34969950;
	const NISAB_GOLD_G   = 87.47852850;

	public static function init() {
		add_shortcode( 'zakat_calculator', array( __CLASS__, 'calculator' ) );
		add_shortcode( 'zakat_gold_rate', array( __CLASS__, 'gold_rate' ) );
		add_shortcode( 'zakat_nisab', array( __CLASS__, 'nisab' ) );
		add_shortcode( 'zakat_fitrana', array( __CLASS__, 'fitrana' ) );
		add_shortcode( 'myzt_fitrana_intl', array( __CLASS__, 'fitrana_intl' ) );
		add_shortcode( 'myzt_nisab_history', array( __CLASS__, 'nisab_history' ) );
		add_shortcode( 'zakat_fidya', array( __CLASS__, 'fidya' ) );
		add_shortcode( 'zakat_hawl', array( __CLASS__, 'hawl' ) );
		add_shortcode( 'zakat_ushr', array( __CLASS__, 'ushr' ) );
		add_shortcode( 'myzt_embed_code', array( __CLASS__, 'embed_code' ) );
		add_shortcode( 'zakat_khums', array( __CLASS__, 'khums' ) );
		add_shortcode( 'zakat_mehr', array( __CLASS__, 'mehr' ) );
		add_shortcode( 'zakat_diyat', array( __CLASS__, 'diyat' ) );
		add_shortcode( 'zakat_wirasat', array( __CLASS__, 'wirasat' ) );
		add_shortcode( 'zakat_iddat', array( __CLASS__, 'iddat' ) );
		add_shortcode( 'zakat_qurbani', array( __CLASS__, 'qurbani' ) );
		add_shortcode( 'myzt_faq', array( __CLASS__, 'faq' ) );
		add_shortcode( 'myzt_author', array( __CLASS__, 'author' ) );
		add_shortcode( 'myzt_answer', array( __CLASS__, 'answer' ) );
		add_shortcode( 'myzt_related', array( __CLASS__, 'related' ) );
		add_shortcode( 'myzt_trust', array( __CLASS__, 'trust' ) );
		add_shortcode( 'myzt_year', array( __CLASS__, 'year' ) );
		add_shortcode( 'myzt_rate', array( __CLASS__, 'rate_inline' ) );
		add_shortcode( 'myzt_mehr', array( __CLASS__, 'mehr_inline' ) );
		add_shortcode( 'myzt_diyat', array( __CLASS__, 'diyat_inline' ) );
		add_shortcode( 'myzt_reviewed', array( __CLASS__, 'reviewed' ) );
		add_shortcode( 'myzt_rate_date', array( __CLASS__, 'rate_date' ) );
		add_shortcode( 'myzt_karat_table', array( __CLASS__, 'karat_table' ) );
		add_shortcode( 'myzt_tola_table', array( __CLASS__, 'tola_table' ) );
		add_shortcode( 'myzt_rate_chart', array( __CLASS__, 'rate_chart' ) );
		add_shortcode( 'myzt_official', array( __CLASS__, 'official_box' ) );
		add_shortcode( 'myzt_history', array( __CLASS__, 'history_table' ) );
		add_shortcode( 'myzt_1448', array( __CLASS__, 'status_1448' ) );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'register_assets' ) );
		add_action( 'wp_footer', array( __CLASS__, 'late_enqueue' ), 1 );
		add_action( 'init', array( __CLASS__, 'no_emoji' ) );
		add_action( 'wp_head', array( __CLASS__, 'contrast_css' ), 99 );
		add_filter( 'generate_post_date_output', array( __CLASS__, 'post_dates' ) );
	}

	/**
	 * Every modern browser draws emoji itself. The WordPress emoji script re-scanned the calculator
	 * after every re-render and swapped in hundreds of images on older systems (audit FIX-050).
	 */
	public static function no_emoji() {
		remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
		remove_action( 'wp_print_styles', 'print_emoji_styles' );
		remove_action( 'wp_enqueue_scripts', 'wp_enqueue_emoji_styles' );
		remove_filter( 'the_content_feed', 'wp_staticize_emoji' );
		remove_filter( 'comment_text_rss', 'wp_staticize_emoji' );
		remove_filter( 'wp_mail', 'wp_staticize_emoji_for_email' );
		add_filter( 'emoji_svg_url', '__return_false' );
	}

	/** The theme's active menu link (#1e73be on #f0f0f0) is 4.33:1; darken it to pass 4.5:1 (audit FIX-052). */
	public static function contrast_css() {
		echo '<style id="myzt-contrast">.main-navigation .main-nav ul li[class*="current-menu-"]>a,.main-navigation .main-nav ul li:hover>a,.main-navigation .main-nav ul li:focus>a{color:#1a65a8}</style>' . "\n";
	}

	public static function register_assets() {
		$v   = MYZAKATTOOL_VERSION;
		$url = MYZAKATTOOL_URL . 'assets/';
		wp_register_style( 'myzt', $url . 'css/app.css', array(), $v );
		$foot = array(
			'in_footer' => true,
			'strategy'  => 'defer',
		);
		wp_register_script( 'myzt-engine', $url . 'js/engine.js', array(), $v, $foot );
		// pdf.js is fetched by app.js only when a report is made, so it costs nothing on page load (audit FIX-049).
		wp_register_script( 'myzt-app', $url . 'js/app.js', array( 'myzt-engine' ), $v, $foot );

		// Load the stylesheet in <head> on our pages to avoid a flash of unstyled content.
		if ( is_singular() ) {
			$post = get_post();
			if ( $post && preg_match( '/\[(zakat_|myzt_)/', $post->post_content ) ) {
				wp_enqueue_style( 'myzt' );
			}
		}
	}

	private static function enqueue() {
		wp_enqueue_style( 'myzt' );
	}

	public static function late_enqueue() {
		// Content blocks (FAQ, author, answer box...) only need the stylesheet; the scripts are for widgets.
		if ( ! self::$needs_js ) {
			return;
		}
		wp_enqueue_script( 'myzt-app' );
		wp_add_inline_script( 'myzt-engine', 'window.MYZT=' . wp_json_encode( self::config() ) . ';', 'before' );
	}

	/** Data handed to the browser: rates, currency list, links. No user data. */
	public static function config() {
		$s     = MYZT_Settings::get();
		$rates = MYZT_Rates::payload();
		$country = '';
		if ( ! empty( $_SERVER['HTTP_CF_IPCOUNTRY'] ) ) {
			$country = strtoupper( substr( sanitize_text_field( wp_unslash( $_SERVER['HTTP_CF_IPCOUNTRY'] ) ), 0, 2 ) );
		}
		$out = array(
			'rates'      => $rates,
			'country'    => $country,
			'currencies' => MYZT_Rates::currencies(),
			'restUrl'    => esc_url_raw( rest_url( 'myzakattool/v1/rates' ) ),
			'jspdfUrl'   => MYZAKATTOOL_URL . 'assets/vendor/jspdf.umd.min.js?ver=4.2.1',
			'pdfUrl'     => MYZAKATTOOL_URL . 'assets/js/pdf.js?ver=' . MYZAKATTOOL_VERSION,
			'siteUrl'    => home_url( '/' ),
			'email'      => $s['contact_email'],
			'urls'       => array(
				'disclaimer'  => self::page_url( 'disclaimer' ),
				'methodology' => self::page_url( 'methodology' ),
				'khums'       => self::page_url( 'khums-calculator' ),
			),
			'fitrana'    => self::fitrana_config( $s ) + array( 'intl' => self::FITRANA_INTL ),
		);
		if ( MYZT_SEO::is_ur() ) {
			$out['lang'] = 'ur'; // Urdu pages always open the widgets in Urdu.
		}
		return $out;
	}

	/**
	 * Fitrana amounts for the fitrana and fidya tools. The owner's amounts from Settings win;
	 * while they are all empty, the last nationally announced Pakistani amounts are used and labelled
	 * as such, so the tools never start at 0 (audit FIX-013).
	 */
	public static function fitrana_config( $s ) {
		$items = array( 'wheat', 'barley', 'dates', 'raisins' );
		$own   = false;
		foreach ( $items as $i ) {
			if ( '' !== (string) $s[ 'fitrana_' . $i ] ) {
				$own = true;
			}
		}
		if ( $own ) {
			$out = array( 'currency' => $s['fitrana_currency'], 'note' => $s['fitrana_note'], 'fallback' => false );
			foreach ( $items as $i ) {
				$out[ $i ] = $s[ 'fitrana_' . $i ];
			}
			return $out;
		}
		$next = self::next_row( 'fitrana' ) ? self::NEXT['fitrana'] : null;
		if ( $next ) {
			return array_merge(
				$next[3],
				array(
					'currency' => 'PKR',
					'note'     => 'Minimum amounts per person announced by the ' . $next[4] . ', for Ramadan 1448 (2027). Pay according to prices in your area; those who can afford it may pay by dates or raisins.',
					'fallback' => false,
				)
			);
		}
		return array(
			'currency' => 'PKR',
			'wheat'    => '300',
			'barley'   => '1100',
			'dates'    => '1600',
			'raisins'  => '3800',
			'note'     => 'Minimum amounts per person announced by the Council of Islamic Ideology, Pakistan, for Ramadan 1447 (February 2026). Amounts for Ramadan 2027 are added when announced. Pay according to prices in your area; those who can afford it may pay by dates or raisins.',
			'fallback' => true,
		);
	}

	/**
	 * Indicative fitrana (and fidya per day) outside Pakistan, one cash value per person whatever the item,
	 * from the body each country's Muslims usually follow, for Ramadan 1447 (March 2026) (SUG-09).
	 * The fitrana and fidya tools use them when the visitor picks that currency; the guide shows them as a table
	 * ([myzt_fitrana_intl]). Update every Ramadan; Saudi Arabia is left out because its scholars require food, not cash.
	 */
	const FITRANA_INTL = array(
		'GBP' => array( 'fitrana' => 5, 'fidya' => 5, 'by' => 'UK charities such as Al Mustafa Welfare Trust (there is no single national body)', 'url' => 'https://www.almustafatrust.org/appeals/fitrana/' ),
		'USD' => array( 'fitrana' => 10, 'fidya' => 15, 'by' => 'Fiqh Council of North America', 'url' => 'https://fiqhcouncil.org/fidyah-and-zakat-al-fitr/' ),
		'CAD' => array( 'fitrana' => 10, 'fidya' => 0, 'by' => 'ICNA Relief Canada and the Muslim Association of Canada', 'url' => 'https://www.icnareliefcanada.ca/' ),
		'AED' => array( 'fitrana' => 25, 'fidya' => 20, 'by' => 'UAE Council for Fatwa (or 2.5 kg of rice)', 'url' => 'https://gulfnews.com/uae/uae-fatwa-council-sets-ramadan-2026-zakat-al-fitr-and-fidyah-values-1.500436380' ),
		'QAR' => array( 'fitrana' => 15, 'fidya' => 0, 'by' => 'Qatar Ministry of Awqaf, Zakat Fund (2.5 kg of rice)', 'url' => 'https://thepeninsulaqatar.com/article/04/03/2026/awqaf-ministry-sets-zakat-al-fitr-at-qr15-per-person' ),
	);

	/** [myzt_fitrana_intl]: table of the FITRANA_INTL figures with their sources (SUG-09). */
	public static function fitrana_intl() {
		$names = array( 'GBP' => 'United Kingdom', 'USD' => 'United States', 'CAD' => 'Canada', 'AED' => 'United Arab Emirates', 'QAR' => 'Qatar' );
		$rows  = '';
		foreach ( self::FITRANA_INTL as $c => $r ) {
			$rows .= '<tr><td>' . esc_html( $names[ $c ] ) . '</td><td>' . esc_html( $c . ' ' . $r['fitrana'] ) . '</td><td>' . esc_html( $r['fidya'] ? $c . ' ' . $r['fidya'] : 'Not set; one fitrana per day (Hanafi)' ) . '</td><td><a href="' . esc_url( $r['url'] ) . '" rel="nofollow noopener" target="_blank">' . esc_html( $r['by'] ) . '</a></td></tr>';
		}
		return '<figure class="wp-block-table"><table><thead><tr><th>Country</th><th>Fitrana per person</th><th>Fidya per day</th><th>Set by</th></tr></thead><tbody>' . $rows . '</tbody></table><figcaption>Ramadan 1447 (March 2026), cash value per person. Check your local mosque each year.</figcaption></figure>';
	}

	/**
	 * Yearly averages behind [myzt_nisab_history]: gold and silver (LBMA PM, USD per troy ounce) and the rupee's
	 * average rate to the dollar. Must match NISAB_HISTORY in assets/js/engine.js (tests/content.test.js checks it) (SUG-11).
	 */
	const NISAB_HISTORY = array(
		2015 => array( 1160.06, 15.68, 102.77 ),
		2016 => array( 1250.80, 17.14, 104.77 ),
		2017 => array( 1257.12, 17.05, 105.46 ),
		2018 => array( 1268.49, 15.71, 121.82 ),
		2019 => array( 1392.60, 16.21, 150.04 ),
		2020 => array( 1769.64, 20.55, 161.84 ),
		2021 => array( 1798.61, 25.14, 162.91 ),
		2022 => array( 1800.09, 21.73, 204.87 ),
		2023 => array( 1940.54, 23.35, 280.36 ),
		2024 => array( 2386.20, 28.27, 278.47 ),
		2025 => array( 3431.54, 40.03, 281.87 ),
	);

	/** [myzt_nisab_history]: silver and gold nisab in each past year, in dollars and rupees, newest first (SUG-11). */
	public static function nisab_history() {
		$oz   = 31.1034768;
		$tola = 11.6638038;
		$rows = '';
		foreach ( array_reverse( self::NISAB_HISTORY, true ) as $y => $h ) {
			$s     = 52.5 * $tola * $h[1] / $oz;
			$g     = 7.5 * $tola * $h[0] / $oz;
			$rows .= '<tr><td>' . (int) $y . '</td><td>$' . number_format( $s ) . '</td><td>Rs ' . self::lakh( $s * $h[2] ) . '</td><td>$' . number_format( $g ) . '</td><td>Rs ' . self::lakh( $g * $h[2] ) . '</td></tr>';
		}
		return '<figure class="wp-block-table"><table><thead><tr><th>Year</th><th>Silver nisab (USD)</th><th>Silver nisab (PKR)</th><th>Gold nisab (USD)</th><th>Gold nisab (PKR)</th></tr></thead><tbody>' . $rows .
			'</tbody></table><figcaption>52.5 tola (612.35 g) of silver and 7.5 tola (87.48 g) of gold at the year\'s average LBMA price, rupees at the year\'s average rate to the dollar. Approximate; Pakistani market prices carry a premium.</figcaption></figure>';
	}

	/** 1234567 -> "12,34,567" (South Asian grouping). */
	private static function lakh( $v ) {
		$n    = (string) round( $v );
		$last = substr( $n, -3 );
		$rest = substr( $n, 0, -3 );
		return ( '' === $rest ? '' : preg_replace( '/\B(?=(\d{2})+(?!\d))/', ',', $rest ) . ',' ) . $last;
	}

	/**
	 * Year in the fitrana and fidya titles: the calendar year, changed on 1 January even before the new amounts
	 * are announced (owner, 30 Dec 2026). The pages themselves name the year each amount belongs to.
	 */
	public static function fitrana_year() {
		return (int) gmdate( 'Y' );
	}

	public static function page_url( $slug ) {
		$p = get_page_by_path( $slug );
		return $p ? get_permalink( $p ) : home_url( '/' . $slug . '/' );
	}

	private static function widget( $name, $atts, $inner = '' ) {
		self::enqueue();
		self::$needs_js = true;
		$data = '';
		foreach ( $atts as $k => $v ) {
			if ( '' !== $v && null !== $v ) {
				$data .= ' data-' . esc_attr( $k ) . '="' . esc_attr( $v ) . '"';
			}
		}
		$wide = 'calculator' === $name ? ' alignwide' : '';
		return '<div class="myzt myzt-' . esc_attr( $name ) . $wide . '" data-widget="' . esc_attr( $name ) . '"' . $data . '>' . $inner .
			'<noscript><p>' . ( MYZT_SEO::is_ur() ? 'کیلکولیٹر استعمال کرنے کے لیے براؤزر میں JavaScript آن کریں۔' : esc_html__( 'Please enable JavaScript to use the calculator.', 'myzakattool' ) ) . '</p></noscript></div>';
	}

	public static function calculator( $atts ) {
		$a = shortcode_atts( array( 'madhab' => '', 'compare' => '', 'tiles' => '', 'currency' => '', 'unit' => '', 'country' => '', 'example' => '' ), $atts, 'zakat_calculator' );
		$a['madhab'] = sanitize_key( $a['madhab'] );
		// Asset pages open the tiles they are about, in the visitor's first visit only (FIX-158).
		$preset = array(
			'tiles'    => preg_replace( '/[^a-z,]/', '', strtolower( $a['tiles'] ) ),
			'currency' => strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) ),
			'unit'     => sanitize_key( $a['unit'] ),
			// A country page keeps its currency and unit for every visitor, wherever they are (FIX-220).
			'country'  => strtoupper( substr( preg_replace( '/[^A-Za-z]/', '', $a['country'] ), 0, 2 ) ),
			// A page's worked example, filled in on request (SUG-04).
			'example'  => sanitize_key( $a['example'] ),
		);
		return self::widget( 'calculator', array( 'madhab' => $a['madhab'], 'compare' => sanitize_key( $a['compare'] ) ) + $preset ) . self::ad_after_calculator();
	}

	private static function ad_after_calculator() {
		return MYZT_Ads::slot( 'calc' );
	}

	/** Server-rendered table so the numbers are in the HTML for search engines; JS adds currency switching. */
	private static function prices_for( $currency ) {
		$r  = self::config()['rates'];
		$fx = 'USD' === $currency ? 1 : ( isset( $r['fx'][ strtolower( $currency ) ] ) ? (float) $r['fx'][ strtolower( $currency ) ] : 0 );
		if ( empty( $r['goldUsdOz'] ) || ! $fx ) {
			return null;
		}
		return array(
			'gold'    => $r['goldUsdOz'] * $fx / 31.1034768,
			'silver'  => $r['silverUsdOz'] * $fx / 31.1034768,
			'updated' => $r['updated'],
			'label'   => 'manual' === $r['source'] ? 'manual rate set by the site owner' : 'international spot rate',
		);
	}

	/** Same look as money() in app.js: lakh grouping and Rs for South Asian currencies. */
	private static function money( $v, $cur ) {
		$n = number_format( round( $v ) );
		if ( in_array( $cur, array( 'PKR', 'INR', 'BDT', 'NPR', 'LKR' ), true ) ) {
			$d    = (string) abs( round( $v ) );
			$last = substr( $d, -3 );
			$rest = substr( $d, 0, -3 );
			$n    = ( '' !== $rest ? preg_replace( '/\B(?=(\d{2})+(?!\d))/', ',', $rest ) . ',' : '' ) . $last;
		}
		$sym = array(
			'PKR' => 'Rs ',
			'INR' => '₹',
			'USD' => '$',
			'GBP' => '£',
			'EUR' => '€',
		);
		return ( isset( $sym[ $cur ] ) ? $sym[ $cur ] : $cur . ' ' ) . $n;
	}

	public static function gold_rate( $atts ) {
		$a   = shortcode_atts( array( 'currency' => 'PKR' ), $atts, 'zakat_gold_rate' );
		$cur = strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) );
		$p   = self::prices_for( $cur );
		$in  = '';
		if ( $p ) {
			$rows = '';
			foreach ( array( 24, 22, 21, 18 ) as $k ) {
				$g     = $p['gold'] * $k / 24;
				$rows .= '<tr><td>' . $k . 'K</td><td>' . esc_html( self::money( $g, $cur ) ) . '</td><td>' . esc_html( self::money( $g * 11.6638038, $cur ) ) . '</td><td>' . esc_html( self::money( $g * 31.1034768, $cur ) ) . '</td></tr>';
			}
			$rows .= '<tr><td>Silver</td><td>' . esc_html( self::money( $p['silver'], $cur ) ) . '</td><td>' . esc_html( self::money( $p['silver'] * 11.6638038, $cur ) ) . '</td><td>' . esc_html( self::money( $p['silver'] * 31.1034768, $cur ) ) . '</td></tr>';
			$in = '<div class="myzt-card"><div class="myzt-scroll"><table class="myzt-table"><thead><tr><th>Purity</th><th>per gram</th><th>per tola</th><th>per ounce</th></tr></thead><tbody>' . $rows . '</tbody></table></div>' . self::rate_note( $p ) . '</div>';
		}
		return self::widget( 'goldrate', array( 'currency' => $cur ), $in );
	}

	public static function nisab( $atts ) {
		$a   = shortcode_atts( array( 'currency' => 'PKR' ), $atts, 'zakat_nisab' );
		$cur = strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) );
		$p   = self::prices_for( $cur );
		$in  = '';
		if ( $p ) {
			$in = '<div class="myzt-card"><table class="myzt-table"><thead><tr><th>Nisab</th><th>Weight</th><th>Value</th></tr></thead><tbody>' .
				'<tr><td>Silver</td><td>612.35 g · 52.5 tola</td><td class="z">' . esc_html( self::money( $p['silver'] * self::NISAB_SILVER_G, $cur ) ) . '</td></tr>' .
				'<tr><td>Gold</td><td>87.48 g · 7.5 tola</td><td class="z">' . esc_html( self::money( $p['gold'] * self::NISAB_GOLD_G, $cur ) ) . '</td></tr>' .
				'</tbody></table>' . self::rate_note( $p ) . '</div>';
		}
		return self::widget( 'nisab', array( 'currency' => $cur ), $in );
	}

	/** [myzt_rate type="gold-tola" currency="PKR"]: one live number inside text. */
	public static function rate_inline( $atts ) {
		$a   = shortcode_atts( array( 'type' => 'gold-tola', 'currency' => 'PKR' ), $atts, 'myzt_rate' );
		$cur = strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) );
		$p   = self::prices_for( $cur );
		if ( ! $p ) {
			return '—';
		}
		$map = array(
			'gold-tola'    => $p['gold'] * 11.6638038,
			'gold-gram'    => $p['gold'],
			'gold22-tola'  => $p['gold'] * 22 / 24 * 11.6638038,
			'silver-tola'  => $p['silver'] * 11.6638038,
			'silver-gram'  => $p['silver'],
			'nisab-silver' => $p['silver'] * self::NISAB_SILVER_G,
			'nisab-gold'   => $p['gold'] * self::NISAB_GOLD_G,
			'gold-tola-zakat'   => $p['gold'] * 11.6638038 * 0.025,
			'gold22-tola-zakat' => $p['gold'] * 22 / 24 * 11.6638038 * 0.025,
			'mehr-fatimi'  => 500 * self::DIRHAM_G * $p['silver'],
			'mehr-minimum' => 10 * self::DIRHAM_G * $p['silver'],
		);
		$v = isset( $map[ $a['type'] ] ) ? $map[ $a['type'] ] : 0;
		return esc_html( self::money( $v, $cur ) );
	}

	public static function fitrana() {
		return self::widget( 'fitrana', array() );
	}

	/** [myzt_reviewed rates="1"]: "Rules last checked" date and, optionally, a dated snapshot of the rates used. */
	public static function reviewed( $atts ) {
		$a    = shortcode_atts( array( 'rates' => '0' ), $atts, 'myzt_reviewed' );
		$s    = MYZT_Settings::get();
		$date = strtotime( $s['rules_reviewed'] . ' 12:00:00' );
		$who  = $s['author_name'] . ( $s['reviewer'] ? ', reviewed by ' . $s['reviewer'] : '' );
		$h    = '<p class="myzt-reviewed" lang="en" dir="ltr" style="font-size:13px;color:#5d736e;border-top:1px solid #dfe9e6;padding-top:8px">';
		if ( $date ) {
			// Without a named reviewer, say the check was the site owner's (FIX-048). A reviewer is named only once there is one.
			$h .= 'Rules last checked: <time datetime="' . esc_attr( gmdate( 'Y-m-d', $date ) ) . '">' . esc_html( wp_date( 'j F Y', $date ) ) . '</time> by ' . esc_html( $who ) .
				( $s['reviewer'] ? '. ' : ' (site owner). ' );
		}
		$r = MYZT_Rates::payload();
		if ( '1' === $a['rates'] && $r['goldUsdOz'] && $r['updated'] ) {
			$pkr = isset( $r['fx']['pkr'] ) ? (float) $r['fx']['pkr'] : 0;
			$h  .= 'Rates on this page: gold $' . esc_html( number_format( $r['goldUsdOz'], 2 ) ) . '/oz, silver $' . esc_html( number_format( $r['silverUsdOz'], 2 ) ) . '/oz' .
				( $pkr ? ', 1 USD = ' . esc_html( number_format( $pkr, 2 ) ) . ' PKR' : '' ) .
				', updated <time datetime="' . esc_attr( gmdate( 'c', $r['updated'] ) ) . '">' . esc_html( wp_date( 'j M Y, H:i T', $r['updated'] ) ) . '</time>' .
				( $r['source'] ? ' (' . esc_html( $r['source'] ) . ')' : '' ) . '. Rates are rounded for display; the figures use the unrounded rates.' .
				( 'manual' !== $r['source'] && self::weekend( $r['updated'] ) ? ' Markets closed at the weekend: last trading price from Friday.' : '' );
		}
		return $h . '</p>';
	}

	public static function hawl() {
		return self::widget( 'hawl', array() );
	}

	public static function ushr() {
		return self::widget( 'ushr', array() );
	}

	/**
	 * [myzt_embed_code currency="PKR" presets="GBP,USD"]: live preview of the embeddable widget plus the code to copy,
	 * with a ready-made copy for each preset currency (SUG-03: mosques in Pakistan, the UK and elsewhere).
	 */
	public static function embed_code( $atts ) {
		$a      = shortcode_atts( array( 'currency' => 'PKR', 'presets' => '' ), $atts, 'myzt_embed_code' );
		$labels = array( 'PKR' => 'Masjid in Pakistan (rupees)', 'GBP' => 'Masjid in the UK (pounds)', 'USD' => 'Masjid in the US (dollars)', 'INR' => 'Masjid in India (rupees)', 'AED' => 'Masjid in the UAE (dirham)', 'SAR' => 'Masjid in Saudi Arabia (riyal)', 'CAD' => 'Masjid in Canada (dollars)', 'EUR' => 'Masjid in Europe (euro)' );
		$list   = array( strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) ) );
		foreach ( explode( ',', $a['presets'] ) as $c ) {
			$c = strtoupper( preg_replace( '/[^A-Za-z]/', '', $c ) );
			if ( 3 === strlen( $c ) && ! in_array( $c, $list, true ) ) {
				$list[] = $c;
			}
		}
		$src   = MYZAKATTOOL_URL . 'assets/js/embed.js?ver=' . MYZAKATTOOL_VERSION;
		$code  = function ( $cur ) use ( $src ) {
			return '<div data-myzt-embed data-currency="' . $cur . '"></div>' . "\n" .
				'<script src="' . $src . '" async></script>' . "\n" .
				'<p style="font-size:12px">Nisab by <a href="' . home_url( '/nisab/' ) . '">My Zakat Tool</a></p>';
		};
		$boxes = '';
		$areas = '';
		foreach ( $list as $i => $cur ) {
			$id     = $i ? 'myzt-embed-code-' . strtolower( $cur ) : 'myzt-embed-code';
			$label  = isset( $labels[ $cur ] ) ? $labels[ $cur ] : $cur;
			$boxes .= $i ? '<div data-myzt-embed data-currency="' . esc_attr( $cur ) . '"></div>' : $code( $cur );
			$areas .= '<p><label for="' . $id . '"><strong>' . ( count( $list ) > 1 ? esc_html( $label ) . ': copy this code' : 'Copy this code:' ) . '</strong></label></p>' .
				'<textarea id="' . $id . '" readonly rows="4" style="width:100%;font:13px monospace;padding:10px;border:1px solid #6b8a83;border-radius:8px" onclick="this.select()">' . esc_textarea( $code( $cur ) ) . '</textarea>';
		}
		self::enqueue();
		return '<div class="myzt myzt-embed-demo"><div style="display:flex;flex-wrap:wrap;gap:12px">' . $boxes . '</div>' . $areas .
			'<p class="myzt-small">Change <code>data-currency="' . esc_html( $list[0] ) . '"</code> to USD, GBP, SAR, AED, INR, BDT or any of about 50 currencies.</p></div>';
	}

	public static function fidya() {
		return self::widget( 'fidya', array() );
	}

	public static function khums() {
		return self::widget( 'khums', array() );
	}

	public static function iddat() {
		return self::widget( 'iddat', array() );
	}

	/** [zakat_qurbani currency="PKR"]: is qurbani wajib, against today's nisab. */
	public static function qurbani( $atts ) {
		$a = shortcode_atts( array( 'currency' => '' ), $atts, 'zakat_qurbani' );
		return self::widget( 'qurbani', array( 'currency' => strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) ) ) );
	}

	// Same figures as engine.js: 1 dirham = 3.0618 g; diyat = 30,630 g of silver (PPC s. 323).
	const DIRHAM_G       = 3.0618;
	const DIYAT_SILVER_G = 30630;
	const DIYAT_FY       = '2026-27';
	const DIYAT_PKR      = 19352390;

	/** [zakat_mehr currency="PKR"]: minimum mehr and Mehr-e-Fatimi in today's money, server-rendered for search engines. */
	public static function mehr( $atts ) {
		$a   = shortcode_atts( array( 'currency' => 'PKR' ), $atts, 'zakat_mehr' );
		$cur = strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) );
		$p   = self::prices_for( $cur );
		$in  = '';
		if ( $p ) {
			$rows = '';
			foreach ( array( 'Minimum mehr (Hanafi), 10 dirham' => 10, 'Mehr-e-Fatimi, 500 dirham' => 500 ) as $label => $d ) {
				$g     = $d * self::DIRHAM_G;
				$rows .= '<tr><td>' . esc_html( $label ) . '</td><td>' . esc_html( number_format( $g, 2 ) ) . ' g · ' . esc_html( number_format( $g / 11.6638038, 2 ) ) . ' tola</td><td class="z">' . esc_html( self::money( $g * $p['silver'], $cur ) ) . '</td></tr>';
			}
			$in = '<div class="myzt-card"><table class="myzt-table"><thead><tr><th>Mehr</th><th>Silver</th><th>Value today</th></tr></thead><tbody>' . $rows . '</tbody></table>' . self::rate_note( $p ) . '</div>';
		}
		return self::widget( 'mehr', array( 'currency' => $cur ), $in );
	}

	/** [zakat_diyat]: notified diyat and the live value of 30,630 g of silver, in rupees. */
	public static function diyat() {
		$p  = self::prices_for( 'PKR' );
		$in = '<div class="myzt-card"><p>Diyat notified for ' . esc_html( self::DIYAT_FY ) . ': <strong>' . esc_html( self::money( self::DIYAT_PKR, 'PKR' ) ) . '</strong></p>' .
			( $p ? '<p>30,630 g of silver at today\'s rate: <strong>' . esc_html( self::money( self::DIYAT_SILVER_G * $p['silver'], 'PKR' ) ) . '</strong> (updated ' . esc_html( wp_date( 'j M Y, H:i', $p['updated'] ) ) . ')</p>' : '' ) . '</div>';
		return self::widget( 'diyat', array(), $in );
	}

	/**
	 * [zakat_wirasat madhab=""]: the inheritance calculator with the shajra and PDF report, in Urdu on Urdu pages and in English elsewhere.
	 * It is a page of its own (assets/wirasat/app.html, built from src/wirasat/ by tools/build-wirasat.js)
	 * shown in a frame, so the theme's styles cannot change the shajra. The frame grows to the
	 * calculator's height, which the page reports with postMessage (assets/js/wirasat-frame.js).
	 */
	public static function wirasat( $atts ) {
		$a   = shortcode_atts( array( 'madhab' => '' ), $atts, 'zakat_wirasat' );
		// rates: the frame shows each heir's gold and silver at today's cached rate (same site only).
		$ur  = MYZT_SEO::is_ur();
		// The English page gets the English calculator (FIX-114); Urdu pages keep the Urdu one.
		$src = add_query_arg( array_filter( array( 'ver' => MYZAKATTOOL_VERSION, 'madhab' => sanitize_key( $a['madhab'] ), 'lang' => $ur ? '' : 'en', 'rates' => rawurlencode( rest_url( 'myzakattool/v1/rates' ) ) ) ), MYZAKATTOOL_URL . 'assets/wirasat/app.html' );
		self::enqueue();
		wp_enqueue_script( 'myzt-wirasat-frame', MYZAKATTOOL_URL . 'assets/js/wirasat-frame.js', array(), MYZAKATTOOL_VERSION, array( 'in_footer' => true ) );
		return '<div class="myzt myzt-wirasat alignwide"><iframe class="myzt-wirasat-frame" src="' . esc_url( $src ) . '" ' . ( $ur ? 'title="وراثت کیلکولیٹر اور شجرہ" lang="ur"' : 'title="Islamic inheritance calculator and family tree" lang="en"' ) . ' loading="lazy" scrolling="no"></iframe></div>';
	}

	/**
	 * [myzt_mehr type="fatimi|minimum" currency="PKR"] and [myzt_diyat type="notified|live"]: one number inside text.
	 * type="fatimi-gold-tola|fatimi-gold22-tola|fatimi-gold-gram": the weight of gold worth Mehr-e-Fatimi today.
	 */
	public static function mehr_inline( $atts ) {
		$a   = shortcode_atts( array( 'type' => 'fatimi', 'currency' => 'PKR' ), $atts, 'myzt_mehr' );
		$cur = strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) );
		$p   = self::prices_for( $cur );
		if ( 0 === strpos( $a['type'], 'fatimi-gold' ) ) {
			if ( ! $p || $p['gold'] <= 0 ) {
				return '—';
			}
			$g = 500 * self::DIRHAM_G * $p['silver'] / $p['gold']; // grams of 24K gold.
			if ( 'fatimi-gold22-tola' === $a['type'] ) {
				$g = $g * 24 / 22;
			}
			return 'fatimi-gold-gram' === $a['type'] ? esc_html( number_format( $g, 1 ) ) : esc_html( number_format( $g / 11.6638038, 2 ) );
		}
		return $p ? esc_html( self::money( ( 'minimum' === $a['type'] ? 10 : 500 ) * self::DIRHAM_G * $p['silver'], $cur ) ) : '—';
	}

	public static function diyat_inline( $atts ) {
		$a = shortcode_atts( array( 'type' => 'notified' ), $atts, 'myzt_diyat' );
		if ( 'live' !== $a['type'] ) {
			return esc_html( self::money( self::DIYAT_PKR, 'PKR' ) );
		}
		$p = self::prices_for( 'PKR' );
		return $p ? esc_html( self::money( self::DIYAT_SILVER_G * $p['silver'], 'PKR' ) ) : '—';
	}

	public static function year() {
		return esc_html( (string) MYZT_Installer::season_year() );
	}

	/** FAQ from the page's _myzt_faq meta; the same data feeds the FAQPage schema. */
	public static function faq() {
		$faq = self::faq_items( get_the_ID() );
		if ( ! $faq ) {
			return '';
		}
		self::enqueue();
		$h = '<h2 class="myzt-faq-h">' . ( MYZT_SEO::is_ur() ? 'اکثر پوچھے جانے والے سوالات' : 'Frequently asked questions' ) . '</h2><div class="myzt myzt-faq">';
		foreach ( $faq as $item ) {
			$h .= '<details><summary>' . esc_html( $item['q'] ) . '</summary><p>' . wp_kses_post( $item['a'] ) . '</p></details>';
		}
		return $h . '</div>';
	}

	public static function faq_items( $post_id ) {
		$raw = get_post_meta( $post_id, '_myzt_faq', true );
		$faq = is_string( $raw ) ? json_decode( $raw, true ) : $raw;
		return is_array( $faq ) ? array_values(
			array_filter(
				$faq,
				function ( $i ) {
					return ! empty( $i['q'] ) && ! empty( $i['a'] );
				}
			)
		) : array();
	}

	/** GeneratePress prints two unlabelled dates under a guide's title: label them "Published … · Updated …" (FIX-133). */
	public static function post_dates( $output ) {
		$post = get_post();
		if ( ! $post ) {
			return $output;
		}
		$ur   = MYZT_SEO::is_ur();
		$time = function ( $class, $iso, $text, $prop ) {
			return '<time class="' . $class . '" datetime="' . esc_attr( $iso ) . '" itemprop="' . $prop . '" style="display:inline">' . esc_html( $text ) . '</time>';
		};
		$out  = ( $ur ? 'شائع: ' : 'Published ' ) . $time( 'entry-date published', get_the_date( 'c', $post ), get_the_date( 'j F Y', $post ), 'datePublished' );
		if ( get_the_modified_date( 'Y-m-d', $post ) !== get_the_date( 'Y-m-d', $post ) ) {
			$out .= ' · ' . ( $ur ? 'تازہ ترین: ' : 'Updated ' ) . $time( 'updated', get_the_modified_date( 'c', $post ), get_the_modified_date( 'j F Y', $post ), 'dateModified' );
		}
		return '<span class="posted-on">' . $out . '</span> ';
	}

	/** The author's bio on the About page (FIX-132). */
	public static function author_page() {
		return self::page_url( 'about' ) . '#ali-ahmad';
	}

	public static function author() {
		self::enqueue();
		$s        = MYZT_Settings::get();
		$post     = get_post();
		$modified = $post ? get_the_modified_date( 'j F Y', $post ) : '';
		$initials = strtoupper( substr( $s['author_name'], 0, 1 ) );
		$name     = '<a href="' . esc_url( self::author_page() ) . '" rel="author">' . esc_html( $s['author_name'] ) . '</a>';
		$ur       = MYZT_SEO::is_ur();
		$l        = $ur
			? array( 'by' => 'تحریر:', 'reviewed' => 'نظرِ ثانی:', 'updated' => 'تازہ ترین:', 'how' => 'ہم حساب کیسے کرتے ہیں' )
			: array( 'by' => 'By', 'reviewed' => 'Reviewed by', 'updated' => 'Updated', 'how' => 'How we calculate' );
		$review   = $s['reviewer'] ? ' · <b>' . $l['reviewed'] . '</b> ' . esc_html( $s['reviewer'] ) : '';
		return '<div class="myzt myzt-author"' . ( $ur ? ' dir="rtl"' : '' ) . '><span class="av" aria-hidden="true">' . esc_html( $initials ) . '</span><div><b>' . $l['by'] . '</b> ' . $name . $review .
			' · ' . $l['updated'] . ' <span dir="ltr">' . esc_html( $modified ) . '</span> · <a href="' . esc_url( self::page_url( 'methodology' ) ) . '">' . $l['how'] . '</a> · <a href="mailto:' . esc_attr( $s['contact_email'] ) . '">' . esc_html( $s['contact_email'] ) . '</a></div></div>';
	}

	public static function answer( $atts, $content = '' ) {
		self::enqueue();
		$a = shortcode_atts( array( 'q' => '' ), $atts, 'myzt_answer' );
		return '<div class="myzt myzt-answer"><div class="k">' . ( MYZT_SEO::is_ur() ? 'مختصر جواب' : 'Quick answer' ) . '</div><p><b>' . esc_html( $a['q'] ) . '</b> ' . wp_kses_post( do_shortcode( $content ) ) . self::as_of( $content ) . '</p></div>';
	}

	/** " (rate of 18 Oct 2026, 11:45 GMT)" after a quick answer that quotes a live figure, so a copied snippet keeps its date (FIX-144). */
	private static function as_of( $content ) {
		if ( ! preg_match( '/\[myzt_(rate|mehr)\b|\[myzt_diyat[^\]]*live/', $content ) ) {
			return '';
		}
		$t = (int) self::config()['rates']['updated'];
		if ( ! $t ) {
			return '';
		}
		$when = '<time datetime="' . esc_attr( gmdate( 'c', $t ) ) . '">' . esc_html( gmdate( 'j M Y, H:i', $t ) ) . ' GMT</time>';
		return MYZT_SEO::is_ur()
			? ' <span class="myzt-asof">(ریٹ: <span dir="ltr">' . $when . '</span>)</span>'
			: ' <span class="myzt-asof">(rate of ' . $when . ')</span>';
	}

	public static function trust() {
		self::enqueue();
		$s     = MYZT_Settings::get();
		$ur    = MYZT_SEO::is_ur();
		$items = $ur
			? array( '✓ ہر مسلک کے حوالے موجود', '✓ آپ کا ڈیٹا آپ کے آلے پر ہی رہتا ہے', '✓ سونے اور چاندی کے تازہ ریٹ' )
			: array( '✓ Sources listed for each madhab', '✓ Your data stays on your device', '✓ Live gold &amp; silver rates' );
		if ( $s['reviewer'] ) {
			$items[] = ( $ur ? '✓ نظرِ ثانی: ' : '✓ Reviewed by ' ) . esc_html( $s['reviewer'] );
		}
		return '<ul class="myzt myzt-trust"><li>' . implode( '</li><li>', $items ) . '</li></ul>';
	}

	/** [myzt_related slugs="a,b,c,d"]: internal links to related pages. */
	public static function related( $atts ) {
		self::enqueue();
		$a     = shortcode_atts( array( 'slugs' => '' ), $atts, 'myzt_related' );
		$pages = MYZT_Installer::pages();
		$out   = '';
		foreach ( array_filter( array_map( 'trim', explode( ',', $a['slugs'] ) ) ) as $slug ) {
			if ( empty( $pages[ $slug ] ) ) {
				continue;
			}
			$url = self::page_url( $slug );
			if ( get_queried_object_id() && untrailingslashit( get_permalink( get_queried_object_id() ) ) === untrailingslashit( $url ) ) {
				continue;
			}
			$out .= '<a href="' . esc_url( $url ) . '">' . esc_html( $pages[ $slug ]['nav'] ) . '<small>' . esc_html( $pages[ $slug ]['blurb'] ) . '</small></a>';
		}
		return $out ? '<nav class="myzt myzt-related" aria-label="Related">' . $out . '</nav>' : '';
	}

	/** [myzt_rate_date]: the day of the rate snapshot on the page, e.g. "18 October 2026" (FIX-151). */
	public static function rate_date() {
		$t = (int) self::config()['rates']['updated'];
		return $t ? '<time datetime="' . esc_attr( gmdate( 'Y-m-d', $t ) ) . '">' . esc_html( wp_date( 'j F Y', $t ) ) . '</time>' : esc_html( wp_date( 'j F Y' ) );
	}

	private static function rate_note( $p ) {
		return '<p class="myzt-small">Updated ' . esc_html( wp_date( 'j M Y, H:i', $p['updated'] ) ) . ' · ' . esc_html( $p['label'] ) . ' · rates rounded for display' .
			( 'international spot rate' === $p['label'] && self::weekend( $p['updated'] ) ? ' · Markets closed at the weekend: last trading price from Friday' : '' ) . '</p>';
	}

	/** FIX-227: gold and silver markets close from Friday night to Sunday night (UTC). */
	private static function weekend( $ts ) {
		$day = (int) gmdate( 'w', (int) $ts );
		return 6 === $day || ( 0 === $day && (int) gmdate( 'G', (int) $ts ) < 22 );
	}

	/** [myzt_karat_table currency="PKR"]: gold value by karat for 1 g, 10 g, 1 tola and 10 tola, server-rendered (FIX-151). */
	public static function karat_table( $atts ) {
		$a   = shortcode_atts( array( 'currency' => 'PKR' ), $atts, 'myzt_karat_table' );
		$cur = strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) );
		$p   = self::prices_for( $cur );
		if ( ! $p ) {
			return '';
		}
		self::enqueue();
		$rows = '';
		foreach ( array( 24, 22, 21, 18 ) as $k ) {
			$g     = $p['gold'] * $k / 24;
			$rows .= '<tr><td>' . $k . 'K (' . esc_html( number_format( $k / 24 * 100, 1 ) ) . '%)</td><td>' . esc_html( self::money( $g, $cur ) ) . '</td><td>' . esc_html( self::money( $g * 10, $cur ) ) . '</td><td>' . esc_html( self::money( $g * 11.6638038, $cur ) ) . '</td><td>' . esc_html( self::money( $g * 116.638038, $cur ) ) . '</td></tr>';
		}
		return '<div class="myzt myzt-card"><div class="myzt-scroll"><table class="myzt-table"><thead><tr><th>Karat</th><th>1 gram</th><th>10 grams</th><th>1 tola</th><th>10 tola</th></tr></thead><tbody>' . $rows . '</tbody></table></div>' . self::rate_note( $p ) . '</div>';
	}

	/** [myzt_tola_table currency="PKR"]: value and zakat of 1 to 50 tola in 24K and 22K at today's rate (FIX-152, FIX-169). */
	public static function tola_table( $atts ) {
		$a   = shortcode_atts( array( 'currency' => 'PKR' ), $atts, 'myzt_tola_table' );
		$cur = strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) );
		$p   = self::prices_for( $cur );
		if ( ! $p ) {
			return '';
		}
		self::enqueue();
		$rows = '';
		foreach ( array( 1, 2, 3, 4, 5, 6, 7.5, 10, 12, 15, 20, 25, 30, 40, 50 ) as $t ) {
			$v24   = $p['gold'] * 11.6638038 * $t;
			$v22   = $v24 * 22 / 24;
			$rows .= '<tr><td>' . esc_html( (string) $t ) . ' tola (' . esc_html( number_format( $t * 11.6638038, 2 ) ) . ' g)</td><td>' . esc_html( self::money( $v24, $cur ) ) . '</td><td class="z">' . esc_html( self::money( $v24 * 0.025, $cur ) ) . '</td><td class="z">' . esc_html( self::money( $v22 * 0.025, $cur ) ) . '</td></tr>';
		}
		return '<div class="myzt myzt-card"><div class="myzt-scroll"><table class="myzt-table"><thead><tr><th>Gold</th><th>Value (24K)</th><th>Zakat 24K</th><th>Zakat 22K</th></tr></thead><tbody>' . $rows . '</tbody></table></div>' . self::rate_note( $p ) . '</div>';
	}

	/** [myzt_rate_chart currency="PKR"]: 30-day chart of 24K gold and silver per tola from the saved daily rates (FIX-151). */
	public static function rate_chart( $atts ) {
		$a   = shortcode_atts( array( 'currency' => 'PKR' ), $atts, 'myzt_rate_chart' );
		$cur = strtoupper( preg_replace( '/[^A-Za-z]/', '', $a['currency'] ) );
		$k   = strtolower( $cur );
		$pts = array();
		foreach ( array_slice( MYZT_Rates::history(), -30, null, true ) as $day => $r ) {
			$fx = 'usd' === $k ? 1 : ( isset( $r[ $k ] ) ? (float) $r[ $k ] : 0 );
			if ( $fx > 0 && ! empty( $r['g'] ) ) {
				$pts[ $day ] = array( $r['g'] * $fx / 31.1034768 * 11.6638038, $r['s'] * $fx / 31.1034768 * 11.6638038 );
			}
		}
		if ( count( $pts ) < 2 ) {
			return '';
		}
		self::enqueue();
		$gold = array_column( array_values( $pts ), 0 );
		$min  = min( $gold );
		$max  = max( $gold );
		$span = $max > $min ? $max - $min : 1;
		$n    = count( $pts ) - 1;
		$line = array();
		foreach ( $gold as $i => $v ) {
			$line[] = round( 10 + $i * 580 / $n, 1 ) . ',' . round( 150 - ( $v - $min ) / $span * 130, 1 );
		}
		$days  = array_keys( $pts );
		$first = reset( $pts );
		$last  = end( $pts );
		$chg   = ( $last[0] - $first[0] ) / $first[0] * 100;
		$label = '24K gold per tola in ' . $cur . ', ' . wp_date( 'j M', strtotime( $days[0] ) ) . ' to ' . wp_date( 'j M Y', strtotime( end( $days ) ) );
		$svg   = '<svg viewBox="0 0 600 170" width="100%" role="img" aria-label="' . esc_attr( $label ) . '" style="max-height:220px"><polyline fill="none" stroke="currentColor" stroke-width="2.5" points="' . implode( ' ', $line ) . '"/></svg>';
		$rows  = '';
		foreach ( array_slice( $pts, -7, null, true ) as $day => $v ) {
			$rows = '<tr><td>' . esc_html( wp_date( 'j M Y', strtotime( $day ) ) ) . '</td><td>' . esc_html( self::money( $v[0], $cur ) ) . '</td><td>' . esc_html( self::money( $v[1], $cur ) ) . '</td></tr>' . $rows;
		}
		return '<figure class="myzt myzt-card myzt-chart" style="color:var(--z-teal,#0f766e)"><figcaption><strong>' . esc_html( $label ) . '</strong></figcaption>' . $svg .
			'<p class="myzt-small" style="color:inherit">Low ' . esc_html( self::money( $min, $cur ) ) . ' · High ' . esc_html( self::money( $max, $cur ) ) . ' · Change ' . esc_html( ( $chg >= 0 ? '+' : '' ) . number_format( $chg, 1 ) ) . '% over ' . count( $pts ) . ' days</p>' .
			'<div class="myzt-scroll" style="color:var(--z-ink)"><table class="myzt-table"><thead><tr><th>Day</th><th>24K gold, 1 tola</th><th>Silver, 1 tola</th></tr></thead><tbody>' . $rows . '</tbody></table></div>' .
			'<p class="myzt-small">Daily international spot rates (one reading a day), converted at that day\'s exchange rate.</p></figure>';
	}

	/**
	 * Official Pakistani figures, newest first (FIX-154, FIX-167). On announcement day add the new row at the top
	 * and set 'pending' to false; every box and table on the site follows.
	 */
	/**
	 * Ramadan 1448 (2027) figures, waiting for announcement day (FIX-215, SUG-01).
	 * To publish one: fill its line and change the first value from false to true. That single line
	 * adds the row to the official box and history table, clears "not announced yet", puts the figure
	 * in the /zakat-2027-pakistan/ title and, for fitrana, switches the fitrana calculator. README.md
	 * "Announcement day" has the steps. Fitrana amounts are plain rupees per person, no commas.
	 */
	const NEXT = array(
		'fitrana'    => array( false, '1448', '2027', array( 'wheat' => '', 'barley' => '', 'dates' => '', 'raisins' => '' ), 'Council of Islamic Ideology, DD Mon 2027', '' ),
		'bank-nisab' => array( false, '1448', '2027', 'Rs 0,00,000', 'Ministry of Poverty Alleviation, DD Mon 2027', '' ),
	);

	/** The announced 1448 row for $type in official() row format, or null while it is not live. */
	public static function next_row( $type ) {
		$n = isset( self::NEXT[ $type ] ) ? self::NEXT[ $type ] : null;
		if ( ! $n || true !== $n[0] ) {
			return null;
		}
		$amount = $n[3];
		if ( is_array( $amount ) ) {
			$parts = array();
			foreach ( $amount as $item => $v ) {
				if ( '' !== (string) $v ) {
					$parts[] = self::money( (float) $v, 'PKR' ) . ' (' . $item . ')';
				}
			}
			$amount = implode( ', ', $parts );
		}
		return array( $n[1], $n[2], $amount, $n[4], $n[5] );
	}

	/** Short figure for titles: "Rs 5,50,000" (bank nisab) or "Rs 350" (fitrana by wheat); '' while not live. */
	public static function next_figure( $type ) {
		$r = self::next_row( $type );
		if ( ! $r ) {
			return '';
		}
		if ( 'fitrana' === $type ) {
			$w = self::NEXT['fitrana'][3]['wheat'];
			return '' !== (string) $w ? self::money( (float) $w, 'PKR' ) : '';
		}
		return $r[2];
	}

	/** {t2027}: the /zakat-2027-pakistan/ title, with the 1448 figures in it once they are announced. */
	public static function title_2027() {
		$parts = array();
		if ( self::next_figure( 'bank-nisab' ) ) {
			$parts[] = 'Nisab ' . self::next_figure( 'bank-nisab' );
		}
		if ( self::next_figure( 'fitrana' ) ) {
			$parts[] = 'Fitrana ' . self::next_figure( 'fitrana' );
		}
		return $parts ? 'Zakat 2027 Pakistan: ' . implode( ', ', $parts ) . ( count( $parts ) < 2 ? ', CZ-50 Dates' : '' ) : 'Zakat 2027 Pakistan: Bank Deduction, CZ-50, Nisab, Fitrana';
	}

	/** [myzt_1448 type="fitrana|bank-nisab"]: one sentence, "not announced yet" until NEXT goes live, then the figure. */
	public static function status_1448( $atts ) {
		$a = shortcode_atts( array( 'type' => 'fitrana' ), $atts, 'myzt_1448' );
		$r = self::next_row( $a['type'] );
		if ( 'bank-nisab' === $a['type'] ) {
			return $r
				? esc_html( 'The deduction nisab for Ramadan 1448 is ' . $r[2] . ' (' . $r[3] . ').' )
				: 'The government notifies the deduction nisab a few days before; in 2026 it was Rs 5,03,529.';
		}
		return $r
			? esc_html( 'The fitrana for Ramadan 1448 is ' . $r[2] . ' per person (' . $r[3] . '); the fitrana calculator uses these amounts.' )
			: 'The fitrana for Ramadan 1448 has not been announced yet. For Ramadan 2026 the Council of Islamic Ideology gave Rs 300 per person by wheat and Rs 1,600 by dates; in 2025 it was Rs 220 by wheat. When the 2027 amounts are out, the calculator switches to them on the same day.';
	}

	public static function official() {
		$all = array(
			'bank-nisab' => array(
				'name'    => 'Nisab for bank zakat deduction in Pakistan',
				'pending' => 'Ramadan 1448 (February 2027): not announced yet. It is usually notified a few days before 1 Ramadan.',
				'rows'    => array(
					array( '1447', '2026', 'Rs 5,03,529', 'Ministry of Poverty Alleviation, 16 Feb 2026 (silver at Rs 9,591 a tola)', 'https://profit.pakistantoday.com.pk/2026/02/17/pakistan-fixes-zakat-nisab-at-rs503529-for-ramadan-2026/' ),
					array( '1446', '2025', 'Rs 1,79,689', 'Government of Pakistan, before Ramadan 2025', 'https://profit.pakistantoday.com.pk/?p=188369' ),
					array( '1445', '2024', 'Rs 1,35,179', 'Ministry of Poverty Alleviation, before Ramadan 2024', 'https://www.geo.tv/latest/533992-minimum-nisab-fixed-at-rs135179-for-zakat' ),
					array( '1444', '2023', 'Rs 1,03,159', 'Administrator General Zakat, March 2023', 'https://www.geo.tv/latest/477602-minimum-nisab-set-at-rs103159-for-zakat-deduction' ),
					array( '1443', '2022', 'Rs 88,927', 'Government of Pakistan, March 2022 (some reports round it to Rs 88,000)', 'https://propakistani.pk/2022/03/31/govt-announces-nisab-of-zakat-for-2022/amp/' ),
					array( '1442', '2021', 'Rs 80,933', 'Poverty Alleviation and Social Safety Division, April 2021', 'https://pid.gov.pk/site/press_detail/16316' ),
				),
			),
			'fitrana'    => array(
				'name'    => 'Fitrana (sadaqat al-fitr) per person, Council of Islamic Ideology',
				'pending' => 'Ramadan 1448 (February 2027): not announced yet. The Council usually announces it shortly before or early in Ramadan.',
				'rows'    => array(
					array( '1447', '2026', 'Rs 300 (wheat), Rs 1,100 (barley), Rs 1,600 (dates), Rs 3,800 (raisins)', 'Council of Islamic Ideology, 9 Feb 2026; Rs 200 for subsidised flour', 'https://www.app.com.pk/?p=1159356' ),
					array( '1446', '2025', 'Rs 220 (wheat), Rs 450 (barley), Rs 1,650 (dates), Rs 2,500 (raisins)', 'Council of Islamic Ideology, March 2025', 'https://www.dawn.com/news/1893247' ),
					array( '1445', '2024', 'Rs 300 (wheat flour)', 'Shariah Board Pakistan; we have not found the Council\'s own figure for this year', 'https://english.aaj.tv/news/30356809' ),
				),
			),
			'diyat'      => array(
				'name'    => 'Diyat in Pakistan (value of 30,630 g of silver)',
				'pending' => 'Fiscal year 2027-28: due from 1 July 2027.',
				'rows'    => array(
					array( '', '2026-27', 'Rs 1,93,52,390', 'Finance Division notification, 27 Jul 2026 (in force from 1 July 2026)', 'https://finance.gov.pk/circulars/circular_27072026.pdf' ),
					array( '', '2025-26', 'Rs 98,28,670', 'Federal Government, in force from 1 July 2025', '' ),
				),
			),
		);
		foreach ( array_keys( self::NEXT ) as $type ) {
			$row = self::next_row( $type );
			if ( $row ) {
				array_unshift( $all[ $type ]['rows'], $row );
				$all[ $type ]['pending'] = '';
			}
		}
		return $all;
	}

	/** [myzt_official type="bank-nisab|fitrana|fidya|diyat"]: "Official figure" box with the latest announced value and its source (FIX-154). */
	public static function official_box( $atts ) {
		$a    = shortcode_atts( array( 'type' => 'bank-nisab' ), $atts, 'myzt_official' );
		$type = 'fidya' === $a['type'] ? 'fitrana' : $a['type'];
		$all  = self::official();
		if ( empty( $all[ $type ] ) ) {
			return '';
		}
		self::enqueue();
		$o   = $all[ $type ];
		$r   = $o['rows'][0];
		$src = $r[4] ? '<a href="' . esc_url( $r[4] ) . '" rel="noopener" target="_blank">' . esc_html( $r[3] ) . '</a>' : esc_html( $r[3] );
		$for = ( $r[0] ? 'Ramadan ' . $r[0] . ' (' . $r[1] . ')' : $r[1] );
		$lead = 'fidya' === $a['type'] ? 'In the Hanafi madhab, fidya for one fast equals one fitrana. ' : '';
		return '<div class="myzt myzt-official myzt-card" style="border-left:4px solid var(--z-teal,#0f766e)"><p><strong>Official figure: ' . esc_html( $o['name'] ) . '</strong></p>' .
			'<p>' . esc_html( $lead ) . 'Latest announced, for ' . esc_html( $for ) . ': <strong>' . esc_html( $r[2] ) . '</strong> (' . $src . ').</p>' .
			( $o['pending'] ? '<p class="myzt-small">Next: ' . esc_html( $o['pending'] ) . ' We update this box on the day it is announced.</p>' : '' ) . '</div>';
	}

	/** [myzt_history type="bank-nisab|fitrana|diyat"]: past years with sources (FIX-167). */
	public static function history_table( $atts ) {
		$a   = shortcode_atts( array( 'type' => 'bank-nisab' ), $atts, 'myzt_history' );
		$all = self::official();
		if ( empty( $all[ $a['type'] ] ) ) {
			return '';
		}
		self::enqueue();
		$o    = $all[ $a['type'] ];
		$hijri = '' !== $o['rows'][0][0];
		$rows = '';
		foreach ( $o['rows'] as $r ) {
			$src   = $r[4] ? '<a href="' . esc_url( $r[4] ) . '" rel="noopener" target="_blank">' . esc_html( $r[3] ) . '</a>' : esc_html( $r[3] );
			$rows .= '<tr><td>' . esc_html( $hijri ? $r[1] . ' (' . $r[0] . ' AH)' : $r[1] ) . '</td><td>' . esc_html( $r[2] ) . '</td><td>' . $src . '</td></tr>';
		}
		return '<div class="myzt myzt-card"><div class="myzt-scroll"><table class="myzt-table"><thead><tr><th>Year</th><th>Amount</th><th>Announced by (source)</th></tr></thead><tbody>' . $rows . '</tbody></table></div></div>';
	}
}
