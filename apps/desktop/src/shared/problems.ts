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
    unlisted: 'El servidor no deja ver lo que hay en esta carpeta.',
    pathTooLong: 'La ruta es demasiado larga para la papelera.',
    taken: 'Ya hay algo con ese nombre en esta carpeta.',
    badName: 'Ese nombre no sirve para un servidor.',
    serverChanged: 'El sitio ahora apunta a otro servidor.',
    history: 'No se pudo guardar una copia de lo que había, así que no se tocó nada.',
    missing: 'Ya no está en el servidor, o es un enlace que no lleva a ningún archivo.',
    notText: 'No es un archivo de texto.',
    tooBig: 'Pesa más de 5 MB, demasiado para editarlo aquí.',
    noSuchCharacter: 'La codificación del archivo no tiene este carácter:',
    noVersion: 'Esa versión ya no está guardada.',
    noPlan: 'Este sitio no tiene copias preparadas.',
    noFolder: 'No está la carpeta de las copias. Puede que su disco no esté conectado.',
    noSpace: 'No hay espacio en el disco de las copias.',
    otherFolder: 'En esa carpeta no están las copias de este sitio.',
    copying: 'Hay una copia en curso. Espera a que termine o detenla.',
    stopped: 'Se detuvo antes de terminar.',
    cache: 'Es caché: el sitio la vuelve a hacer solo.',
    dependencies: 'Son paquetes que se vuelven a instalar.',
    otherBackups: 'Son copias que ya hace otra herramienta. Solo se trae su última base de datos.',
    log: 'Es un registro que solo crece.',
    noDownloads: 'No se pudo llegar a las descargas de Stowbay.',
    unexpected: 'Pasó algo que no esperábamos.',
};

export const explain = (error: ApiError) => MESSAGES[error.code];

/** With what the server or the system said. */
export const explainAll = (error: ApiError) => `${explain(error)} ${error.detail}`.trim();
