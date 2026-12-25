import type { ApiError } from '@stowbay/api';

const MESSAGES: Record<ApiError['code'], string> = {
    untrustedCertificate: 'Tu sistema no reconoce el certificado de este servidor.',
    timeout: 'El servidor no respondió a tiempo.',
    login: 'El usuario o la contraseña no son correctos.',
    refused: 'El servidor lo rechazó.',
    tls: 'No se pudo cifrar la conexión.',
    noEncryption: 'Este servidor no ofrece una conexión cifrada.',
    connection: 'No se pudo conectar con el servidor.',
    io: 'Falló la lectura o la escritura en este equipo.',
    passwordNeeded: 'Escribe la contraseña para conectarte.',
    keychain: 'No se pudo usar el llavero del sistema.',
    database: 'No se pudieron leer los datos guardados.',
    noSite: 'El sitio ya no está conectado.',
    tooMany: 'El servidor no admite más conexiones por ahora.',
    incomplete: 'El archivo no llegó completo.',
    incompleteList: 'El servidor no enseñó todo lo que hay en esta carpeta: puede faltar algo.',
    pathTooLong: 'La ruta es demasiado larga para la papelera.',
    taken: 'Ya hay algo con ese nombre en esta carpeta.',
    badName: 'Ese nombre no sirve para un servidor.',
    serverChanged: 'El sitio ahora apunta a otro servidor.',
    unexpected: 'Pasó algo que no esperábamos.',
};

export const explain = (error: ApiError) => MESSAGES[error.code];
