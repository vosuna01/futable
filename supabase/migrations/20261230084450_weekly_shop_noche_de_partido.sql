-- La colección nueva se prepara desactivada. Activar ventas solo después del despliegue verificado.
begin;
insert into public.cosmetic_catalog(id,name,slot,cost,enabled,collection_key,introduced_on) values
 ('shirt-faro','Camiseta Faro','shirt',85,false,'2026-12-30-noche','2026-12-30'),
 ('shorts-banda','Shorts de Banda','shorts',60,false,'2026-12-30-noche','2026-12-30'),
 ('base-noche','Base Noche','base',115,false,'2026-12-30-noche','2026-12-30');
commit;
