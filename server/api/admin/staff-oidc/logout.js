import {logoutPreviewStaffOidc} from '../../_lib/staffOidcPreviewRoutes.js';
export default async function handler(req,res){
  return logoutPreviewStaffOidc(req,res);
}
