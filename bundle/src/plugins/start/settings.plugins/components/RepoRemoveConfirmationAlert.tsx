import { Design } from '@valenced/discord/design'
import type { Repo } from '@valenced/plugins/_/repositories'

const { AlertModal, AlertActionButton, Text } = Design

export default function RepoRemoveConfirmationAlert({
    repo,
    action,
}: {
    repo: Repo
    action: () => Promise<void> | void
}) {
    return (
        <AlertModal
            title="Remove repository?"
            content={
                <Text color="text-default">
                    <Text variant="body-md/semibold" color="text-default">
                        {repo.name ?? repo.url}
                    </Text>{' '}
                    will be removed.
                </Text>
            }
            actions={
                <>
                    <AlertActionButton
                        onPress={action}
                        text="Remove"
                        variant="destructive"
                    />
                    <AlertActionButton text="Cancel" variant="secondary" />
                </>
            }
        />
    )
}
