/** Router state that opens the customers page with the "Add customer" form. */
export const ADD_CUSTOMER_STATE = { addCustomer: true };

export function asksToAddCustomer(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'addCustomer' in state && state.addCustomer === true;
}
