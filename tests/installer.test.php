<?php
/**
 * When a plugin page's date (dateModified, sitemap lastmod) moves on an update (FIX-104, audit L-9).
 * Runs MYZT_Installer::refresh() on a fake post store. Run: php tests/installer.test.php
 */
define( 'ABSPATH', __DIR__ );
$meta  = array();
$posts = array();
$saves = 0; // wp_update_post calls: the only thing here that moves post_modified.
function get_post_meta( $id, $k, $one = false ) {
	global $meta;
	return isset( $meta[ $id ][ $k ] ) ? $meta[ $id ][ $k ] : '';
}
function update_post_meta( $id, $k, $v ) {
	global $meta;
	$meta[ $id ][ $k ] = $v;
}
function delete_post_meta( $id, $k ) {
	global $meta;
	unset( $meta[ $id ][ $k ] );
}
function get_post_field( $f, $id ) {
	global $posts;
	return $posts[ $id ]->$f;
}
function wp_update_post( $a ) {
	global $posts, $saves;
	++$saves;
	foreach ( $a as $k => $v ) {
		$posts[ $a['ID'] ]->$k = $v;
	}
}
function clean_post_cache( $id ) {}
function wp_json_encode( $v, $o = 0 ) {
	return json_encode( $v, $o );
}
function wp_slash( $v ) {
	return $v;
}
class MYZT_SEO {
	public static $rate = '100';
	public static function fill( $s, $x = true ) {
		return str_replace( '{rate:gold}', self::$rate, $s );
	}
}
class Fake_DB {
	public $posts = 'posts';
	public function update( $t, $a, $w ) {
		global $posts;
		foreach ( $a as $k => $v ) {
			$posts[ $w['ID'] ]->$k = $v;
		}
	}
}
$wpdb = new Fake_DB();
require __DIR__ . '/../includes/class-installer.php';
$refresh = new ReflectionMethod( 'MYZT_Installer', 'refresh' );
if ( PHP_VERSION_ID < 80100 ) {
	$refresh->setAccessible( true );
}

$def = array(
	'title'   => 'Iddat',
	'seo'     => 'Iddat {rate:gold}',
	'desc'    => 'Gold {rate:gold}',
	'content' => 'Text',
	'faq'     => array( array( 'q' => 'A?', 'a' => 'B' ) ),
);
// The page as 1.24.0 left it: text recorded, no record of the title and FAQ yet.
$posts[1] = (object) array( 'ID' => 1, 'post_name' => 'iddat', 'post_title' => 'Iddat', 'post_excerpt' => 'Gold 100', 'post_content' => 'Text', 'post_date_gmt' => 'a', 'post_modified_gmt' => 'b' );
$meta[1]  = array( '_myzt_managed' => 1, '_myzt_hash' => md5( 'Text' ), '_myzt_src' => md5( 'Text' ) );

$fail = 0;
function step( $name, $def, $moves ) {
	global $refresh, $posts, $saves, $fail;
	$before = $saves;
	$refresh->invoke( null, $posts[1], $def );
	if ( ( $saves > $before ) !== $moves ) {
		echo "FAIL: $name should " . ( $moves ? '' : 'not ' ) . "move the page date\n";
		++$fail;
	}
}
step( 'the first run, which only records', $def, false );
step( 'an update with no change', $def, false );
$def['faq'][0]['a'] = 'C';
step( 'a changed FAQ answer', $def, true );
step( 'the next run after it', $def, false );
$def['seo'] = 'Iddat calculator {rate:gold}';
step( 'a changed search title', $def, true );
$def['title'] = 'Iddat Calculator';
step( 'a changed heading', $def, true );
MYZT_SEO::$rate = '200';
step( 'a new gold rate', $def, false );
$def['desc'] = 'New {rate:gold}';
step( 'a changed description', $def, false );
$def['content'] = 'New text';
step( 'changed text', $def, true );
$posts[1]->post_content = 'Edited by the owner';
$def['faq'][0]['a']     = 'D';
step( 'a page the owner edited', $def, false );
if ( $fail ) {
	exit( 1 );
}
echo "Installer date checks OK\n";
