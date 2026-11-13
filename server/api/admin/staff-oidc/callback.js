import {callbackPreviewStaffOidc} from '../../_lib/staffOidcPreviewRoutes.js';
export default async function handler(req,res){
  return callbackPreviewStaffOidc(req,res);
}
