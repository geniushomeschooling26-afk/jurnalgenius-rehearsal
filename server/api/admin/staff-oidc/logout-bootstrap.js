import {bootstrapPreviewStaffLogout} from '../../_lib/staffOidcPreviewRoutes.js';
export default async function handler(req,res){
  return bootstrapPreviewStaffLogout(req,res);
}
