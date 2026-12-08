/**
 * Ad slot filler. Loaded with `defer` (see includes/assets.php +
 * nwlist_defer_scripts() in the theme, matched by the 'nwlist' handle
 * prefix), so the DOM is fully parsed by the time this runs â no need to
 * wait for DOMContentLoaded.
 *
 * Every `.nwl-ad-slot` holds one or two inert <template> elements (one per
 * breakpoint that has ad code). This script decides which ONE template
 * applies using window.innerWidth (never getComputedStyle/offsetParent â
 * under this theme's non-render-blocking CSS + deferred JS, computed style
 * can report the browser default instead of the CSS-declared value if this
 * script runs before the stylesheet has swapped in) and clones only that
 * one into the live DOM. The other breakpoint's markup never leaves its
 * <template> tag, so it never executes â the two variants are never both
 * "live" at once.
 */
(function () {
	'use strict';

	var cfg          = window.nwlistAdsConfig || {};
	var MOBILE_MAX    = cfg.mobileMaxWidth || 767;
	var LAZY_MARGIN   = cfg.lazyRootMargin || '300px';

	function isMobile() {
		return window.innerWidth <= MOBILE_MAX;
	}

	function fillSlot( slot ) {
		if ( slot.classList.contains( 'nwl-ad-slot--filled' ) ) {
			return;
		}
		var bp  = isMobile() ? 'mobile' : 'desktop';
		var tpl = slot.querySelector( 'template[data-nwl-bp="' + bp + '"]' );

		// Either way, the templates are gone after this: a slot that has no
		// code for the current breakpoint must never later clone the OTHER
		// breakpoint's code in (e.g. on a resize-driven re-check) â that
		// would be the same "unused variant becomes live" bug this whole
		// template-clone pattern exists to prevent.
		var templates = slot.querySelectorAll( 'template' );
		for ( var i = 0; i < templates.length; i++ ) {
			templates[ i ].remove();
		}

		if ( ! tpl ) {
			return;
		}

		slot.appendChild( tpl.content.cloneNode( true ) );
		slot.classList.add( 'nwl-ad-slot--filled' );
	}

	function processImmediate() {
		var slots = document.querySelectorAll( '.nwl-ad-slot[data-nwl-immediate="1"]' );
		for ( var i = 0; i < slots.length; i++ ) {
			fillSlot( slots[ i ] );
		}
	}

	function processLazy() {
		var slots = document.querySelectorAll( '.nwl-ad-slot[data-nwl-immediate="0"]:not(.nwl-ad-slot--filled)' );
		if ( ! slots.length ) {
			return;
		}
		if ( ! ( 'IntersectionObserver' in window ) ) {
			for ( var i = 0; i < slots.length; i++ ) {
				fillSlot( slots[ i ] );
			}
			return;
		}
		var observer = new IntersectionObserver(
			function ( entries ) {
				entries.forEach( function ( entry ) {
					if ( entry.isIntersecting ) {
						fillSlot( entry.target );
						observer.unobserve( entry.target );
					}
				} );
			},
			{ rootMargin: LAZY_MARGIN }
		);
		for ( var j = 0; j < slots.length; j++ ) {
			observer.observe( slots[ j ] );
		}
	}

	function initAnchorDismiss() {
		var buttons = document.querySelectorAll( '[data-nwl-ad-anchor-dismiss]' );
		for ( var i = 0; i < buttons.length; i++ ) {
			buttons[ i ].addEventListener( 'click', function ( e ) {
				var wrap = e.currentTarget.closest( '[data-nwl-ad-anchor-wrap]' );
				if ( ! wrap ) {
					return;
				}
				wrap.setAttribute( 'hidden', '' );
				try {
					sessionStorage.setItem( 'nwl_ad_anchor_dismissed', '1' );
				} catch ( err ) {
					// Private browsing / storage disabled â dismissal just won't persist across pages.
				}
			} );
		}

		try {
			if ( '1' === sessionStorage.getItem( 'nwl_ad_anchor_dismissed' ) ) {
				var wraps = document.querySelectorAll( '[data-nwl-ad-anchor-wrap]' );
				for ( var j = 0; j < wraps.length; j++ ) {
					wraps[ j ].setAttribute( 'hidden', '' );
				}
			}
		} catch ( err ) {
			// Ignore â same as above.
		}
	}

	processImmediate();
	processLazy();
	initAnchorDismiss();
})();
