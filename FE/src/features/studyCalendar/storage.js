const prefix='study-calendar:';
export function clearCalendarStorage(ma_nguoi_dung) {
 for(const store of [sessionStorage,localStorage])for(let i=store.length-1;i>=0;i--){const key=store.key(i);if(key?.startsWith(`${prefix}${ma_nguoi_dung}:`))store.removeItem(key);}
}
