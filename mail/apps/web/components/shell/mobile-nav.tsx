import Link from "@/components/routing/navigation";
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  AccountSessionMenuGroup,
  AccountSignOutMenuItem,
} from "@/components/auth/account-sessions";
import { CreateCollectionDialog } from "@/components/mail/create-collection-dialog";
import { FolderMark } from "@/components/mail/folder-mark";
import { FocusMark } from "@/components/ui/focus-mark";
import { MailAccountIcon } from "@/components/mail/mail-account-icon";
import { IconButton } from "@/components/ui/icon-button";
import { Icons } from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";
import type { FolderCounts } from "@redakt/core/mail/folder-counts";
import { getMailConnectorDefinition } from "@redakt/core/mail/connectors";
import {
  collectionViewId,
  mailFolderHref,
  mailFocusHref,
  mailSettingsHref,
} from "@redakt/core/mail/routes";
import type { MailAccount, MailCollection } from "@redakt/core/mail/types";
import { colors } from "@/theme/tokens.stylex";
import { mailFoldersForAccount } from "./sidebar";

const styles = stylex.create({
  root: {
    display: "none",
    "@media (max-width: 640px)": {
      display: "inline-flex",
      /* Shares the tab strip's baseline, so it keeps the same clearance the
         inactive tabs do rather than running into the pane. */
      marginBlockEnd: 4,
    },
  },
  current: {
    display: "inline-flex",
    color: colors.textMuted,
  },
  label: {
    flex: 1,
    minWidth: 0,
  },
  count: {
    color: colors.textFaint,
    fontVariantNumeric: "tabular-nums",
  },
});

export function MobileNav({
  accounts,
  account,
  folder,
  folderCounts,
  collections,
  showFocus,
  onCompose,
  onSignOut,
}: {
  accounts: MailAccount[];
  account: MailAccount;
  folder: string;
  folderCounts: FolderCounts;
  collections: MailCollection[];
  showFocus: boolean;
  onCompose: () => void;
  onSignOut: () => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const collectionKind = account.connector === "gmail" ? "label" : "folder";
  return (
    <>
      <div {...stylex.props(styles.root)}>
        <Menu.Root>
          <Menu.Trigger
            render={<IconButton type="button" aria-label="Mail menu" />}
          >
            <Icons.inbox size={15} />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner sideOffset={6} align="start">
              <Menu.Popup>
                <Menu.Item onClick={onCompose}>
                  <Menu.Icon>
                    <Icons.compose size={16} />
                  </Menu.Icon>
                  <Menu.Label>New email</Menu.Label>
                </Menu.Item>
                <Menu.Separator />
                {showFocus ? (
                  <Menu.Item
                    aria-current={folder === "focus" ? "true" : undefined}
                    render={<Link href={mailFocusHref(account.id)} />}
                  >
                    <FocusMark size={14} />
                    <span {...stylex.props(styles.label)}>Focus</span>
                    {folder === "focus" ? (
                      <span {...stylex.props(styles.current)}>
                        <Icons.check size={14} />
                      </span>
                    ) : null}
                  </Menu.Item>
                ) : null}
                {mailFoldersForAccount(account).map((item) => {
                  const Icon = item.icon;
                  return (
                    <Menu.Item
                      key={item.id}
                      aria-current={folder === item.id ? "true" : undefined}
                      render={
                        <Link
                          href={mailFolderHref(item.id, undefined, account.id)}
                        />
                      }
                    >
                      <Icon size={14} />
                      <span {...stylex.props(styles.label)}>{item.label}</span>
                      <span {...stylex.props(styles.count)}>
                        {folderCounts[item.id]}
                      </span>
                      {folder === item.id ? (
                        <span {...stylex.props(styles.current)}>
                          <Icons.check size={14} />
                        </span>
                      ) : null}
                    </Menu.Item>
                  );
                })}
                <Menu.Separator />
                {collections.map((collection) => {
                  const view = collectionViewId(collection.id);
                  return (
                    <Menu.Item
                      key={collection.id}
                      aria-current={folder === view ? "true" : undefined}
                      render={
                        <Link
                          href={mailFolderHref(view, undefined, account.id)}
                        />
                      }
                    >
                      {collection.kind === "label" ? (
                        <Icons.tag size={14} />
                      ) : (
                        <FolderMark
                          seed={collection.id}
                          color={collection.color}
                          icon={collection.icon}
                          size="compact"
                        />
                      )}
                      <span {...stylex.props(styles.label)}>
                        {collection.name}
                      </span>
                      {typeof collection.total === "number" ? (
                        <span {...stylex.props(styles.count)}>
                          {collection.total}
                        </span>
                      ) : null}
                      {folder === view ? (
                        <span {...stylex.props(styles.current)}>
                          <Icons.check size={14} />
                        </span>
                      ) : null}
                    </Menu.Item>
                  );
                })}
                <Menu.Item onClick={() => setCreateOpen(true)}>
                  <Menu.Icon>
                    <Icons.add size={16} />
                  </Menu.Icon>
                  <Menu.Label>Create {collectionKind}</Menu.Label>
                </Menu.Item>
                <Menu.Separator />
                <Menu.Group>
                  <Menu.GroupLabel>Mailboxes</Menu.GroupLabel>
                  {accounts.map((item) => (
                    <Menu.Item
                      key={item.id}
                      aria-label={`${getMailConnectorDefinition(item.connector).label} mailbox, ${item.email}`}
                      render={
                        <Link
                          href={mailFolderHref("inbox", undefined, item.id)}
                        />
                      }
                    >
                      <MailAccountIcon connector={item.connector} />
                      <Menu.Label>{item.email}</Menu.Label>
                      {item.id === account.id ? (
                        <Menu.Trailing>
                          <Icons.check size={14} />
                        </Menu.Trailing>
                      ) : null}
                    </Menu.Item>
                  ))}
                </Menu.Group>
                <Menu.Separator />
                <AccountSessionMenuGroup />
                <Menu.Separator />
                <Menu.Item
                  render={<Link href={mailSettingsHref("account")} />}
                >
                  <Menu.Icon>
                    <Icons.settings size={16} />
                  </Menu.Icon>
                  <Menu.Label>Settings</Menu.Label>
                </Menu.Item>
                <Menu.Separator />
                <AccountSignOutMenuItem onSignOut={onSignOut} />
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <CreateCollectionDialog
        accountId={account.id}
        kind={collectionKind}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
    </>
  );
}
