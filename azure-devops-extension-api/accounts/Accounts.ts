import { IVssRestClientOptions } from "azure-devops-extension-api/Common";
import { RestClientBase } from "../common/RestClientBase";
import { Account, AccountCreateInfoInternal, AccountsRestClient } from "azure-devops-extension-api/Accounts";
import { fake } from "../common/fixtures";
import { accounts } from "./Data";

/**
 * Mocked AccountsRestClient
 */
export class MockAccountsRestClient extends RestClientBase {
    public TYPE = AccountsRestClient;
    constructor(options: IVssRestClientOptions) {
        super(options);
    }

    createAccount(_info: AccountCreateInfoInternal, _usePrecreated?: boolean): Promise<Account> {
        return new Promise(resolve => resolve(fake.helpers.arrayElement(accounts)));
    }

    getAccount(_accountId: string): Promise<Account> {
        return new Promise(resolve => resolve(fake.helpers.arrayElement(accounts)));
    }

    getAccounts(_ownerId?: string, _memberId?: string, _properties?: string): Promise<Account[]> {
        return new Promise(resolve => resolve(accounts));
    }
}
