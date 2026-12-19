// Ficha pública de un equipo: si quien la abre tiene sesión en la plataforma, pasa directo al equipo dentro de la aplicación.
// Los visitantes sin sesión se quedan en la ficha pública. No lee ni envía nada más que el estado de sesión.
const id=document.body.dataset.eq;
if(id)fetch('/api/status',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(s=>{if(s&&s.user)location.replace('/#equipment='+encodeURIComponent(id));}).catch(()=>{});
