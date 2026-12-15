import * as botCtx from './context.js';

class DataBase {
    getFile = () => {
        return botCtx.getDatabasePath();
    }

    getMode = () => {
        return botCtx.getStorageMode();
    }

    read = async () => {
        const res = await botCtx.initStorage();
        return res.data;
    }

    write = async (data, force = false) => {
        if (data) {
            botCtx.setRootDb(data);
        }
        return botCtx.flushStorage(force);
    }
}

export default DataBase;
