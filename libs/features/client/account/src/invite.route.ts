/*
 * THE PAGE AN INVITE LINK OPENS, on its own entry
 * (`@creativo/features/client/account/invite`): loaded by
 * `/invite/:invitationId` alone, so a friend who follows a link downloads
 * none of the account's pages.
 */
export * from './lib/client-invite/client-invite';
