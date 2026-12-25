// What there is to know about every copy, under the changes of the one that is chosen.
import type { ReactNode } from 'react';
import type { BackupOverview } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { cn } from 'cn';
import { Database, HardDrive, Settings, TriangleAlert, type LucideIcon } from 'lucide-react';
import { formatDate, formatSize, nameOf } from '@/shared/format';
import { ask } from '../store';

function Card(props: {
    icon: LucideIcon;
    title: string;
    text: string;
    colours: string;
    className?: string;
    children: ReactNode;
}) {
    const { icon: Icon, title, text, colours, className, children } = props;
    return (
        <section
            className={cn(
                'flex shrink-0 items-center gap-3.5 rounded-xl px-4 leading-[1.45] @max-[520px]:py-2.5',
                className
            )}
        >
            <Icon className={cn('size-[18px] shrink-0', colours)} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h3
                    className="line-clamp-1 font-medium wrap-anywhere select-text @max-[520px]:line-clamp-2"
                    title={title}
                >
                    {title}
                </h3>
                <p className="@max-[520px]:hidden">{text}</p>
            </div>
            {children}
        </section>
    );
}

export function DatabaseCard({ dump }: { dump: BackupOverview['dump'] }) {
    const button = (
        <Button variant="secondary" onClick={() => ask({ kind: 'database' })}>
            {dump ? 'Cómo funciona' : 'Cómo incluirla'}
        </Button>
    );
    if (dump) {
        return (
            <Card
                icon={Database}
                colours="text-success"
                className="mb-2 bg-success/10 py-3"
                title="La base de datos también viene en la copia"
                text={`La última que dejó tu sitio es de ${formatDate(dump[1])}: ${nameOf(dump[0])}.`}
            >
                {button}
            </Card>
        );
    }
    return (
        <Card
            icon={TriangleAlert}
            colours="text-warning"
            className="mb-2 bg-warning/10 py-3"
            title="La base de datos no está en estas copias"
            text="Entradas, pedidos y usuarios viven en ella, y FTP no la puede copiar."
        >
            {button}
        </Card>
    );
}

export function FolderCard({ overview: { plan, size } }: { overview: BackupOverview }) {
    return (
        <Card
            icon={HardDrive}
            colours="text-primary"
            className="bg-card py-3.5 [&_p]:text-muted-foreground"
            title={plan!.folder}
            text={`Carpeta normal: la puedes abrir sin la app. Ocupa ${formatSize(size)} y guarda los cambios de 30 días.`}
        >
            <Button variant="secondary" onClick={() => ask({ kind: 'plan' })}>
                <Settings className="size-[15px]" /> Ajustes
            </Button>
        </Card>
    );
}
