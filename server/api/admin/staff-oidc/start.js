import {startPreviewStaffOidc} from '../../_lib/staffOidcPreviewRoutes.js';
export default async function handler(req,res){
  return startPreviewStaffOidc(req,res);
}
