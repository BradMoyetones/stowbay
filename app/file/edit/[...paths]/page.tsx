import { ftpService } from '@/features/ftp/services/ftp-service';
import { joinPath } from '@/features/ftp/utils/helpers';
import FileEditor from './components/editor';

type Props = {
    params: Promise<{ paths: string[] }>;
};

export default async function page({ params }: Props) {
    const { paths } = await params;

    const filePath = paths && paths.length > 0
        ? `/${paths.join('/')}`
        : '/';

    console.log("Joined path:", filePath);


    const fileContent = await ftpService.getFileContent(filePath);

    return (
        <div>
            <FileEditor
                fileContent={fileContent}
                fileName={paths[paths.length - 1]}
            />
        </div>
    );
}
