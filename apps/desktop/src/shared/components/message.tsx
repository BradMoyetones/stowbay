import type { ReactNode } from 'react';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@stowbay/ui/empty';

/** What there is to say when there is nothing to show. `children` are the buttons with what can be done. */
export function Message(props: { title: string; text: string; children?: ReactNode }) {
    return (
        <Empty>
            <EmptyHeader>
                <EmptyTitle>{props.title}</EmptyTitle>
                <EmptyDescription className="wrap-anywhere select-text">{props.text}</EmptyDescription>
            </EmptyHeader>
            {props.children && <EmptyContent>{props.children}</EmptyContent>}
        </Empty>
    );
}
