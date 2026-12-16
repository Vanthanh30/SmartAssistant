import { api } from '../../lib/api.js';
export const calendarKey=owner=>['study-calendar',owner];
export const loadSessions=(params,signal)=>api('/lich-hoc?'+new URLSearchParams(params),{signal});
export const calendarWrite=(path,body,csrfToken,method='POST')=>api(path,{method,body,csrfToken,timeoutMs:path==='/lich-hoc/goi-y'||body.studyScope||body.session?.studyScope?180000:30000});
export { toSession } from './sessionRequest.js';
