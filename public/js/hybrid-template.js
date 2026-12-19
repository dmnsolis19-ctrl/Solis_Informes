// Plantilla firmable: puesta en marcha de sistema híbrido (generador + paneles + baterías).
// Las lecturas quedan en blanco; solo se precargan etiquetas, unidades y equipos de referencia.
const readings = pairs => pairs.map(([label,unit])=>({label,unit,value:'',reference:''}));
const section = (title) => ({title,content:'',required:false});
export const hybridTemplate={
 label:'Puesta en marcha sistema híbrido (generador + paneles + baterías)',shortLabel:'Sistema híbrido',icon:'PH',prefix:'PH',code:'TEC-HIB-001',signable:true,
 title:'Puesta en marcha de sistema híbrido',subtitle:'GENERADOR · PANELES · BATERÍAS',
 description:'Puesta en marcha de un sistema híbrido con inversores Victron, baterías Pylontech, generador diésel y paneles. Se firma por el técnico y el cliente.',
 defaultService:'Puesta en marcha',serviceOptions:['Puesta en marcha','Ajuste de parámetros','Prueba funcional','Visita de seguimiento'],
 equipment:{equipmentType:'Sistema híbrido',brand:'Victron Energy',model:'3 × MultiPlus-II 48/10000/140 · Cerbo GX',controller:'PS0600',fuel:'Diésel',phase:'Trifásico'},
 assets:[
  {tag:'INV',name:'Inversor/cargador trifásico',model:'3 × Victron MultiPlus-II 48/10000/140',serial:'',notes:''},
  {tag:'GX',name:'Controlador de sistema',model:'Victron Cerbo GX',serial:'',notes:''},
  {tag:'BAT',name:'Banco de baterías de litio',model:'6 × Pylontech UP5000',serial:'',notes:''},
  {tag:'GEN',name:'Generador diésel con controlador',model:'Controlador PS0600',serial:'',notes:''},
  {tag:'PV',name:'Paneles fotovoltaicos',model:'',serial:'',notes:''}
 ],
 customSections:[section('Equipos del sistema'),section('Problema inicial y solución'),section('Modo 1 · Solo generador'),section('Modo 2 · Paneles y generador'),section('Lógica de arranque y parada por SOC'),section('Tiempo estimado de carga')],
 measurements:readings([
  ['Modo 1 · Potencia del generador','W'],['Modo 1 · Consumos AC','W'],['Modo 1 · Carga de baterías','W'],['Modo 1 · SOC','%'],['Modo 1 · Tensión de baterías','V'],['Modo 1 · Corriente de baterías','A'],
  ['Modo 2 · Potencia del generador','W'],['Modo 2 · Potencia solar','W'],['Modo 2 · Consumos AC','W'],['Modo 2 · Carga de baterías','kW'],['Modo 2 · SOC','%'],
  ['Generador · Frecuencia en vacío','Hz'],['Generador · Frecuencia con carga','Hz'],['Generador · Velocidad','rpm'],['Generador · Tensión fase-neutro','V'],['Generador · Tensión fase-fase','V'],
  ['Generador · Corriente L1','A'],['Generador · Corriente L2','A'],['Generador · Corriente L3','A'],['Generador · Potencia activa','kW'],['Generador · Potencia aparente','kVA'],['Generador · Factor de potencia',''],
  ['Generador · Tensión batería de arranque','V'],['Generador · Horas de motor','h']
 ]),
 checklist:['Sincronización generador–inversor','Perfil de red deshabilitado','Frecuencia del generador (52 Hz en vacío / 50,15 Hz con carga)','Arranque y parada por SOC','Parada diurna coherente con el valor configurado','Reloj del controlador','Sensor de combustible','Potencia continua del generador','Corriente de carga por módulo de batería','Umbral de arranque nocturno']
};
