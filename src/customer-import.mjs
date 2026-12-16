// Only an authenticated admin may request this operation; the member's existing
// Durable Object serializes it with normal enrollment, renewal and login.
export function customerRecord(value,admins=[]){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==5||!['email','name','best','banned','expiresAt'].every(k=>Object.hasOwn(value,k)))return null;
 const {email,name,best,banned,expiresAt}=value;
 if(typeof email!=='string'||email.length>254||email!==email.trim().toLowerCase()||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||admins.includes(email))return null;
 if(typeof name!=='string'||name.length>120||!Number.isSafeInteger(best)||best<0||best>613||typeof banned!=='boolean'||!(expiresAt===null||(Number.isSafeInteger(expiresAt)&&expiresAt>0&&expiresAt<=253402300799)))return null;
 return {email,name,best,banned,expiresAt};
}
export async function importCustomer({customer,email,admins,sql,setExpiry,reply}){
 const r=customerRecord(customer,admins);
 if(!r||r.email!==email)return reply({error:'Data anggota tidak valid atau akun dilindungi.'},400);
 // Existing members, including case variants, are never modified.
 if(await sql('SELECT email FROM users WHERE LOWER(TRIM(email))=? LIMIT 1',r.email).first())return reply({status:'skipped'});
 // Set expiry before making the login row visible. Failure leaves no new access.
 // The same per-email room handles member-add and login, preventing enrollment races.
 await setExpiry(r.email,r.expiresAt);
 const result=await sql('INSERT INTO users(email,name,best,banned) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING',r.email,r.name,r.best,r.banned?1:0).run();
 return reply({status:result.meta?.changes===1?'imported':'skipped'});
}
