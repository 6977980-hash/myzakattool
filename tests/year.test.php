<?php
/**
 * Year wording around 1 January: titles, and the one cache purge of a new year.
 * Run: php tests/year.test.php
 */
define( 'ABSPATH', __DIR__ );
$options = array();
$purges  = 0;
$pages   = array(
	1 => (object) array( 'ID' => 1, 'post_name' => 'haq-mehr-calculator', 'seo' => 'Haq Mehr Calculator {cyear}' ),
	2 => (object) array( 'ID' => 2, 'post_name' => 'nisab', 'seo' => 'Zakat Nisab {cyear} Today' ),
	3 => (object) array( 'ID' => 3, 'post_name' => 'about', 'seo' => 'About' ),
	4 => (object) array( 'ID' => 4, 'post_name' => 'fitrana-calculator', 'seo' => 'Fitrana Calculator {fyear}' ),
);
function get_option( $k ) {
	global $options;
	return isset( $options[ $k ] ) ? $options[ $k ] : false;
}
function update_option( $k, $v, $a = null ) {
	global $options;
	if ( get_option( $k ) === $v ) {
		return false;
	}
	$options[ $k ] = $v;
	return true;
}
function get_post_meta( $id, $k, $one = false ) {
	global $pages;
	return '_myzt_title' === $k ? $pages[ $id ]->seo : '';
}
function get_post_field( $f, $id ) {
	global $pages;
	return $pages[ $id ]->$f;
}
function get_posts( $a ) {
	global $pages;
	return isset( $a['fields'] ) ? array_keys( $pages ) : array_values( $pages );
}
function do_action( $h ) {
	global $purges;
	$purges += 'litespeed_purge_all' === $h ? 1 : 0;
}
function get_permalink( $id ) {
	return "https://example.test/$id/";
}
function home_url( $p = '' ) {
	return 'https://example.test' . $p;
}
function wp_schedule_single_event( $t, $h, $a ) {}
$asked = array();
function get_post_status( $id ) {
	global $asked;
	$asked[] = $id;
	return 'draft'; // Keeps IndexNow out of the test; the IDs asked for are what we check.
}
class MYZT_Installer {
	public static function season_year() {
		return 2027;
	}
}
class MYZT_Frontend {
	public static function fitrana_year() {
		return (int) gmdate( 'Y' );
	}
	public static function title_2027() {
		return '';
	}
}
require __DIR__ . '/../includes/class-seo.php';
require __DIR__ . '/../includes/class-cache.php';

$fail = 0;
function check( $ok, $msg ) {
	global $fail;
	if ( ! $ok ) {
		echo "FAIL: $msg\n";
		++$fail;
	}
}
$y = gmdate( 'Y' );
check( "Haq Mehr Calculator $y" === MYZT_SEO::page_title( 1 ), 'the haq mehr title shows this year' );
check( "Zakat Nisab $y Today" === MYZT_SEO::page_title( 2 ), 'the nisab title shows this year' );

$options['myzt_cache_year'] = (string) ( $y - 1 );
MYZT_Cache::new_year();
check( 1 === $purges, 'the first request of a new year purges the cache' );
check( array( 1, 2, 4 ) === $asked, 'only pages whose title changed are sent to IndexNow' );
MYZT_Cache::new_year();
check( 1 === $purges, 'later requests do not purge again' );
if ( $fail ) {
	exit( 1 );
}
echo "Year checks OK\n";
