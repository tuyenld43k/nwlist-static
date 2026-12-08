/**
 * Google-authenticated chapter comments.
 *
 * Sign-in happens entirely client-side via Google Identity Services â this
 * script never touches WordPress login/session state. The credential
 * (Google ID token) is decoded here ONLY to show a friendly "signed in as"
 * name/avatar before posting; that decode is NOT trusted for anything else
 * â the actual verification (signature, audience, issuer, expiry,
 * email_verified) happens server-side in the REST endpoint before any
 * comment is stored.
 */
( function () {
	'use strict';

	var root = document.querySelector( '[data-nwl-google-comments]' );
	if ( ! root || ! window.nwlistGoogleComments ) {
		return;
	}

	var cfg = window.nwlistGoogleComments;
	if ( ! cfg.clientId ) {
		return;
	}

	var signinContainer = root.querySelector( '[data-nwl-gc-signin]' );
	var formWrap         = root.querySelector( '[data-nwl-gc-form-wrap]' );
	var form              = root.querySelector( '[data-nwl-gc-form]' );
	var textarea          = form ? form.querySelector( 'textarea[name="content"]' ) : null;
	var statusEl          = root.querySelector( '[data-nwl-gc-status]' );
	var identityEl        = root.querySelector( '[data-nwl-gc-identity]' );
	var signOutBtn        = root.querySelector( '[data-nwl-gc-signout]' );

	var credential = null;

	function decodeJwtPayload( token ) {
		try {
			var b64 = token.split( '.' )[ 1 ].replace( /-/g, '+' ).replace( /_/g, '/' );
			var json = decodeURIComponent(
				atob( b64 )
					.split( '' )
					.map( function ( c ) {
						return '%' + ( '00' + c.charCodeAt( 0 ).toString( 16 ) ).slice( -2 );
					} )
					.join( '' )
			);
			return JSON.parse( json );
		} catch ( e ) {
			return null;
		}
	}

	function showStatus( message ) {
		if ( statusEl ) {
			statusEl.textContent = message || '';
			statusEl.hidden = ! message;
		}
	}

	function showSignedInUI( profile ) {
		if ( signinContainer ) {
			signinContainer.hidden = true;
		}
		if ( formWrap ) {
			formWrap.hidden = false;
		}
		if ( identityEl ) {
			identityEl.innerHTML = '';
			if ( profile && profile.picture ) {
				var img = document.createElement( 'img' );
				img.src = profile.picture;
				img.alt = '';
				img.className = 'nwl-gc-avatar';
				identityEl.appendChild( img );
			}
			var span = document.createElement( 'span' );
			span.textContent = ( profile && ( profile.name || profile.email ) ) || '';
			identityEl.appendChild( span );
		}
	}

	function resetToSignedOut() {
		credential = null;
		if ( signinContainer ) {
			signinContainer.hidden = false;
		}
		if ( formWrap ) {
			formWrap.hidden = true;
		}
		showStatus( '' );
	}

	function handleCredentialResponse( response ) {
		credential = response.credential;
		var profile = decodeJwtPayload( credential );
		showSignedInUI( profile );
	}

	if ( signOutBtn ) {
		signOutBtn.addEventListener( 'click', function () {
			resetToSignedOut();
			if ( window.google && google.accounts && google.accounts.id ) {
				google.accounts.id.disableAutoSelect();
			}
		} );
	}

	function initGsi() {
		if ( ! window.google || ! google.accounts || ! google.accounts.id ) {
			return;
		}
		google.accounts.id.initialize( {
			client_id: cfg.clientId,
			callback: handleCredentialResponse,
			auto_select: false,
		} );
		if ( signinContainer ) {
			google.accounts.id.renderButton( signinContainer, {
				theme: 'outline',
				size: 'large',
				text: 'signin_with',
			} );
		}
	}

	// The GSI script is enqueued with async+defer, so it may not be ready
	// yet at this point â try now, and fall back to window 'load'.
	if ( window.google && window.google.accounts ) {
		initGsi();
	} else {
		window.addEventListener( 'load', initGsi );
	}

	function appendComment( comment ) {
		var list = root.querySelector( '[data-nwl-gc-list]' );
		var empty = root.querySelector( '[data-nwl-gc-empty]' );
		if ( ! list ) {
			return;
		}
		if ( empty ) {
			empty.hidden = true;
		}

		var item = document.createElement( 'div' );
		item.className = 'nwl-gc-comment';

		var avatar = document.createElement( 'img' );
		avatar.className = 'nwl-gc-avatar';
		avatar.alt = '';
		avatar.src = comment.avatar || '';

		var body = document.createElement( 'div' );
		body.className = 'nwl-gc-comment-body';

		var head = document.createElement( 'div' );
		head.className = 'nwl-gc-comment-head';

		var author = document.createElement( 'span' );
		author.className = 'nwl-gc-comment-author';
		author.textContent = comment.author || '';

		var date = document.createElement( 'span' );
		date.className = 'nwl-gc-comment-date';
		date.textContent = comment.date || '';

		var content = document.createElement( 'div' );
		content.className = 'nwl-gc-comment-content';
		content.textContent = comment.content || '';

		head.appendChild( author );
		head.appendChild( date );
		body.appendChild( head );
		body.appendChild( content );
		item.appendChild( avatar );
		item.appendChild( body );
		list.appendChild( item );
	}

	if ( form ) {
		form.addEventListener( 'submit', function ( e ) {
			e.preventDefault();
			if ( ! credential || ! textarea ) {
				return;
			}
			var content = textarea.value.trim();
			if ( ! content ) {
				return;
			}

			var submitBtn = form.querySelector( 'button[type="submit"]' );
			if ( submitBtn ) {
				submitBtn.disabled = true;
			}
			showStatus( '' );

			fetch( cfg.restUrl, {
				method: 'POST',
				credentials: 'same-origin',
				headers: {
					'Content-Type': 'application/json',
					'X-WP-Nonce': cfg.nonce,
				},
				body: JSON.stringify( {
					post_id: cfg.postId,
					content: content,
					credential: credential,
				} ),
			} )
				.then( function ( r ) {
					return r.json().then( function ( data ) {
						return { ok: r.ok, data: data };
					} );
				} )
				.then( function ( res ) {
					if ( ! res.ok ) {
						throw new Error( ( res.data && res.data.message ) || cfg.i18n.error );
					}
					showStatus( res.data.status === 'approved' ? cfg.i18n.posted : cfg.i18n.pending );
					if ( res.data.status === 'approved' && res.data.comment ) {
						appendComment( res.data.comment );
					}
					textarea.value = '';
				} )
				.catch( function ( err ) {
					showStatus( ( err && err.message ) || cfg.i18n.error );
				} )
				.finally( function () {
					if ( submitBtn ) {
						submitBtn.disabled = false;
					}
				} );
		} );
	}
} )();
