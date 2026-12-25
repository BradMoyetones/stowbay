import { isMac } from '@stowbay/api';
import { Toggle } from './toggle';

const PLACE = isMac ? 'en la barra de menús' : 'junto al reloj';

export const Background = () => (
    <>
        <Toggle
            setting="background"
            label="Seguir abierto al cerrar la ventana"
            text={`Stowbay se queda ${PLACE} y las copias y transferencias continúan. Para cerrarlo del todo, usa Salir en su icono.`}
        />
        <Toggle
            setting="autostart"
            label="Abrir al iniciar sesión"
            text={`Se abre ${PLACE}, sin mostrar la ventana, para que las copias se hagan a su hora.`}
        />
    </>
);
