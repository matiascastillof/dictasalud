import json,sys
p=json.load(open(sys.argv[1]))['UserPool']
keep=['Policies','DeletionProtection','LambdaConfig','AutoVerifiedAttributes','SmsVerificationMessage','EmailVerificationMessage','EmailVerificationSubject','VerificationMessageTemplate','SmsAuthenticationMessage','UserAttributeUpdateSettings','MfaConfiguration','DeviceConfiguration','EmailConfiguration','SmsConfiguration','UserPoolTags','AdminCreateUserConfig','UserPoolAddOns','AccountRecoverySetting','UserPoolTier']
out={k:p[k] for k in keep if k in p}
out['UserPoolId']=p['Id']
out['LambdaConfig']=dict(p.get('LambdaConfig') or {}, PreSignUp=sys.argv[2])
json.dump(out,open(sys.argv[3],'w'),indent=1)
