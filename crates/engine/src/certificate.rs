use std::fmt;
use std::sync::{Arc, Mutex};

use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::CryptoProvider;
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{DigitallySignedStruct, SignatureScheme};
use rustls_platform_verifier::Verifier;

/// SHA-256 of a certificate: what the person compares and what is remembered.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Fingerprint(pub [u8; 32]);

impl Fingerprint {
    fn of(certificate: &CertificateDer<'_>) -> Self {
        let digest = ring::digest::digest(&ring::digest::SHA256, certificate);
        Self(digest.as_ref().try_into().expect("SHA-256 is 32 bytes long"))
    }
}

impl fmt::Display for Fingerprint {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (i, byte) in self.0.iter().enumerate() {
            write!(f, "{}{byte:02X}", if i > 0 { ":" } else { "" })?;
        }
        Ok(())
    }
}

/// Accepts what the system accepts and, besides, the one certificate the person trusted for this server.
#[derive(Debug)]
pub(crate) struct CertificateCheck {
    system: Verifier,
    trusted: Option<Fingerprint>,
    rejected: Mutex<Option<Fingerprint>>,
}

impl CertificateCheck {
    pub fn new(provider: Arc<CryptoProvider>, trusted: Option<Fingerprint>) -> Result<Self, rustls::Error> {
        Ok(Self { system: Verifier::new(provider)?, trusted, rejected: Mutex::default() })
    }

    /// The certificate that made the handshake fail, if that was the reason.
    pub fn rejected(&self) -> Option<Fingerprint> {
        *self.rejected.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl ServerCertVerifier for CertificateCheck {
    fn verify_server_cert(
        &self,
        certificate: &CertificateDer<'_>,
        intermediates: &[CertificateDer<'_>],
        name: &ServerName<'_>,
        ocsp: &[u8],
        now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        let found = Fingerprint::of(certificate);
        if self.trusted == Some(found) {
            return Ok(ServerCertVerified::assertion());
        }
        self.system.verify_server_cert(certificate, intermediates, name, ocsp, now).inspect_err(|_| {
            *self.rejected.lock().unwrap_or_else(|e| e.into_inner()) = Some(found);
        })
    }

    // The signature proves the server owns the certificate: it is checked for the trusted one too.
    fn verify_tls12_signature(
        &self,
        message: &[u8],
        certificate: &CertificateDer<'_>,
        signature: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        self.system.verify_tls12_signature(message, certificate, signature)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        certificate: &CertificateDer<'_>,
        signature: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        self.system.verify_tls13_signature(message, certificate, signature)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.system.supported_verify_schemes()
    }
}
