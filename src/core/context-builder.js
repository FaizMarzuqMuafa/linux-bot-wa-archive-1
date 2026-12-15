import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import chalk from 'chalk';
import moment from 'moment-timezone';
import axios from 'axios';
import * as botCtx from './context.js';
import DataBase from './database.js';
import * as pluginLoader from './plugins.js';
import * as prefixMgr from './prefix.js';
import * as interaction from './interaction.js';
import * as messenger from '../services/messenger.js';
import * as menuRenderer from '../services/menu-renderer.js';
import { getBratBuffer, getBratVidBuffer, renderBratCanvas, renderBratHD, renderBratGura } from '../services/brat.js';
import { upscaleImage, removeBackground } from '../services/image-editor.js';
import { downloadFacebook } from '../services/facebook.js';
import { downloadSpotify } from '../services/spotify.js';
import { setAfk } from '../services/afk.js';
import { ISLAMIC_ENGINE } from '../services/islamic.js';
import { toVideo, toAudio, toPTT, toImage, toVideoFromSticker, toGif } from '../utils/converter.js';
import { uploadTop4Top, uploadCatbox, uploadQuax, uploadUguu, uploadPixhost, uploadUniversalTourl, getMimeExt } from '../services/uploader.js';
import { formatFancyFont, getAllFancyFonts, FONT_MAPS } from '../services/fancy-fonts.js';
import * as amRoles from '../services/amroles.js';
import { LoadDataBase } from './serializer.js';

function buildPluginContext(baseCtx = {}) {
    const ctx = {
        fs, path, exec, chalk, moment, axios,
        botCtx, pluginLoader, prefixMgr, menuRenderer,
        messenger, interaction,
        getBratBuffer, getBratVidBuffer, renderBratCanvas, renderBratHD, renderBratGura,
        upscaleImage, removeBackground,
        downloadFacebook, downloadSpotify,
        setAfk, ISLAMIC_ENGINE,
        toVideo, toAudio, toPTT, toImage, toVideoFromSticker, toGif,
        uploadTop4Top, uploadCatbox, uploadQuax, uploadUguu, uploadPixhost, uploadUniversalTourl, getMimeExt,
        formatFancyFont, getAllFancyFonts, FONT_MAPS,
        amRoles, LoadDataBase, DataBase,
        ...baseCtx
    };
    return ctx;
}

export { buildPluginContext };
export default { buildPluginContext };
