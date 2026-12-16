begin;
-- Stock remains disabled until the verified client is public.
insert into public.cosmetic_catalog(id,name,slot,cost,enabled,collection_key,introduced_on) values
 ('shirt-rayo','Camiseta Rayo','shirt',80,false,'2026-12-09-saque','2026-12-09'),
 ('boots-grip','Grip de pista','boots',65,false,'2026-12-09-saque','2026-12-09'),
 ('base-saque','Base Saque','base',95,false,'2026-12-09-saque','2026-12-09');
commit;
