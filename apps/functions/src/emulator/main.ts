// Only the emulator build imports the payment adapters and test handlers.
export * from '../main';
export {
  manageDeposit,
  stripeTestWebhook,
  reconcileDepositOnAppointmentChange,
} from './deposit.endpoints';
