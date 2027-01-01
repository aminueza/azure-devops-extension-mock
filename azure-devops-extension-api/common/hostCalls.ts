export interface HostCall {
    service: string;
    method: string;
    args: unknown[];
}

const calls: HostCall[] = [];
const openDialogs: Array<(result: unknown) => void> = [];
let logging = false;

export const recordHostCall = (service: string, method: string, ...args: unknown[]): void => {
    calls.push({ service, method, args });
    if (logging) {
        console.log(`${service}.${method}`, ...args);
    }
};

export const trackOpenDialog = <TResult>(options?: { onClose?: (result: TResult | undefined) => void }): void => {
    openDialogs.push(result => options?.onClose?.(result as TResult | undefined));
};

export const hostCalls = {
    all: (): HostCall[] => [...calls],
    of: (method: string, service?: string): HostCall[] =>
        calls.filter(call => call.method === method && (service === undefined || call.service === service)),
    last: (method: string, service?: string): HostCall | undefined => hostCalls.of(method, service).pop(),
    reset: (): void => {
        calls.length = 0;
        openDialogs.length = 0;
    },
    log: (enabled: boolean): void => {
        logging = enabled;
    },
    openDialogCount: (): number => openDialogs.length,
    closeDialog: (result?: unknown): void => {
        const close = openDialogs.pop();
        if (close === undefined) {
            throw new Error("No dialog or panel is open");
        }
        close(result);
    }
};
