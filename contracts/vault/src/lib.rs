//! CreditDiff test vault.
//!
//! One contract holds many customers' funds. Each customer deposits to their own muxed
//! address `W… = vault + mux id` (CAP-0084); the SAC `transfer` lands on the vault and
//! records the id in its event, without calling this contract. The vault itself only
//! guards the pooled balance: funds leave solely through `withdraw`, which the operator
//! fixed at deployment must authorize. Who each mux id belongs to is the operator's
//! off-chain registry — exactly what CreditDiff audits.
#![no_std]

use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env};

#[contracttype]
enum Key {
    Operator,
}

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, operator: Address) {
        env.storage().instance().set(&Key::Operator, &operator);
    }

    /// The only address allowed to move funds out of the vault.
    pub fn operator(env: Env) -> Address {
        env.storage().instance().get(&Key::Operator).unwrap()
    }

    /// Sends `amount` of `token` from the vault to `to`. Requires the operator's authorization.
    pub fn withdraw(env: Env, token: Address, to: Address, amount: i128) {
        Self::operator(env.clone()).require_auth();
        token::Client::new(&env, &token).transfer(&env.current_contract_address(), &to, &amount);
    }
}

#[cfg(test)]
mod test {
    use super::{Vault, VaultClient};
    use soroban_sdk::{testutils::Address as _, token, Address, Env, IntoVal};
    use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};

    fn setup() -> (Env, Address, Address, Address) {
        let env = Env::default();
        let operator = Address::generate(&env);
        let vault = env.register(Vault, (&operator,));
        let issuer = Address::generate(&env);
        let sac = env.register_stellar_asset_contract_v2(issuer).address();
        env.mock_all_auths();
        token::StellarAssetClient::new(&env, &sac).mint(&vault, &1_000);
        (env, vault, operator, sac)
    }

    #[test]
    fn operator_can_withdraw() {
        let (env, vault, operator, sac) = setup();
        let vault = VaultClient::new(&env, &vault);
        let to = Address::generate(&env);
        vault.withdraw(&sac, &to, &300);
        assert_eq!(env.auths()[0].0, operator);
        let tok = token::Client::new(&env, &sac);
        assert_eq!(tok.balance(&to), 300);
        assert_eq!(tok.balance(&vault.address), 700);
    }

    #[test]
    fn anyone_else_is_refused() {
        let (env, vault, _operator, sac) = setup();
        let vault = VaultClient::new(&env, &vault);
        let thief = Address::generate(&env);
        env.mock_auths(&[MockAuth {
            address: &thief,
            invoke: &MockAuthInvoke {
                contract: &vault.address,
                fn_name: "withdraw",
                args: (&sac, &thief, 300_i128).into_val(&env),
                sub_invokes: &[],
            },
        }]);
        assert!(vault.try_withdraw(&sac, &thief, &300).is_err());
        assert_eq!(token::Client::new(&env, &sac).balance(&vault.address), 1_000);
    }
}
