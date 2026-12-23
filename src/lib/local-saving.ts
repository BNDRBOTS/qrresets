/**
 * Nothing is written to this device until the visitor turns saving on.
 *
 * LOCAL_SAVING_GUARD runs in <head> before any other script. While saving is
 * off, every Web Storage write (ours or a library's) stays in memory for the
 * current visit. Reading and removing data already on the device still work.
 */
export const CONSENT_KEY = "bndr:local-saving";

export const LOCAL_SAVING_GUARD = `(function(){
if(window.bndrSaving)return;
var K=${JSON.stringify(CONSENT_KEY)},P=Storage.prototype,S=P.setItem,G=P.getItem,R=P.removeItem;
var mem=new Map(),session=new Map();
function box(s){return s===window.sessionStorage?session:mem}
function on(){try{return G.call(window.localStorage,K)==="on"}catch(e){return false}}
function emit(n,k){setTimeout(function(){window.dispatchEvent(new CustomEvent(n,{detail:{key:k}}))},0)}
P.setItem=function(k,v){k=String(k);
 if(on()){try{S.call(this,k,v)}catch(e){emit("bndr:saving-error",k);throw e}return}
 box(this).set(k,String(v));if(k.indexOf("bndr:")===0)emit("bndr:saving-blocked",k)};
P.getItem=function(k){var m=box(this);return m.has(String(k))?m.get(String(k)):G.call(this,k)};
P.removeItem=function(k){box(this).delete(String(k));R.call(this,k)};
window.bndrSaving={
 isOn:on,
 turnOn:function(){try{S.call(window.localStorage,K,"on");mem.forEach(function(v,k){S.call(window.localStorage,k,v)});mem.clear()}catch(e){emit("bndr:saving-error",K);return false}emit("bndr:saving-changed",K);return true},
 turnOff:function(){R.call(window.localStorage,K);emit("bndr:saving-changed",K)},
 clear:function(){mem.clear();session.clear();var keep=on();window.localStorage.clear();window.sessionStorage.clear();if(keep)S.call(window.localStorage,K,"on");emit("bndr:saving-changed",K)}
};
})();`;

export interface LocalSaving {
  isOn(): boolean;
  turnOn(): boolean;
  turnOff(): void;
  clear(): void;
}

export function localSaving(): LocalSaving | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { bndrSaving?: LocalSaving }).bndrSaving ?? null;
}
