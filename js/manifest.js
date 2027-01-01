// Builds the small file that tells Word where this add-in lives.
export const ID = '6f1d2c94-3b0e-4d57-9a68-2c51e7b8f4a3';
export function manifest(base) {
  const u = p => (base + p).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'), origin = new URL(base).origin;
  const str = (id, v) => `        <bt:String id="${id}" DefaultValue="${v}"/>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<OfficeApp xmlns="http://schemas.microsoft.com/office/appforoffice/1.1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bt="http://schemas.microsoft.com/office/officeappbasictypes/1.0" xmlns:ov="http://schemas.microsoft.com/office/taskpaneappversionoverrides" xsi:type="TaskPaneApp">
  <Id>${ID}</Id>
  <Version>1.0.0.0</Version>
  <ProviderName>Personal add-in</ProviderName>
  <DefaultLocale>en-US</DefaultLocale>
  <DisplayName DefaultValue="Marginalia"/>
  <Description DefaultValue="Checks academic writing in Word and helps you rewrite it."/>
  <IconUrl DefaultValue="${u('icons/icon-32.png')}"/>
  <HighResolutionIconUrl DefaultValue="${u('icons/icon-64.png')}"/>
  <SupportUrl DefaultValue="${u('index.html')}"/>
  <AppDomains>
    <AppDomain>${origin}</AppDomain>
  </AppDomains>
  <Hosts>
    <Host Name="Document"/>
  </Hosts>
  <DefaultSettings>
    <SourceLocation DefaultValue="${u('panel.html')}"/>
  </DefaultSettings>
  <Permissions>ReadWriteDocument</Permissions>
  <VersionOverrides xmlns="http://schemas.microsoft.com/office/taskpaneappversionoverrides" xsi:type="VersionOverridesV1_0">
    <Hosts>
      <Host xsi:type="Document">
        <DesktopFormFactor>
          <GetStarted>
            <Title resid="Marg.Brand"/>
            <Description resid="Marg.Start"/>
            <LearnMoreUrl resid="Marg.Help"/>
          </GetStarted>
          <ExtensionPoint xsi:type="PrimaryCommandSurface">
            <OfficeTab id="TabHome">
              <Group id="Marg.Group">
                <Label resid="Marg.Brand"/>
                <Icon>
                  <bt:Image size="16" resid="Marg.I16"/>
                  <bt:Image size="32" resid="Marg.I32"/>
                  <bt:Image size="80" resid="Marg.I80"/>
                </Icon>
                <Control xsi:type="Button" id="Marg.Open">
                  <Label resid="Marg.Brand"/>
                  <Supertip>
                    <Title resid="Marg.Brand"/>
                    <Description resid="Marg.Start"/>
                  </Supertip>
                  <Icon>
                    <bt:Image size="16" resid="Marg.I16"/>
                    <bt:Image size="32" resid="Marg.I32"/>
                    <bt:Image size="80" resid="Marg.I80"/>
                  </Icon>
                  <Action xsi:type="ShowTaskpane">
                    <TaskpaneId>Marg.Pane</TaskpaneId>
                    <SourceLocation resid="Marg.Panel"/>
                  </Action>
                </Control>
              </Group>
            </OfficeTab>
          </ExtensionPoint>
        </DesktopFormFactor>
      </Host>
    </Hosts>
    <Resources>
      <bt:Images>
        <bt:Image id="Marg.I16" DefaultValue="${u('icons/icon-16.png')}"/>
        <bt:Image id="Marg.I32" DefaultValue="${u('icons/icon-32.png')}"/>
        <bt:Image id="Marg.I80" DefaultValue="${u('icons/icon-80.png')}"/>
      </bt:Images>
      <bt:Urls>
        <bt:Url id="Marg.Panel" DefaultValue="${u('panel.html')}"/>
        <bt:Url id="Marg.Help" DefaultValue="${u('index.html')}"/>
      </bt:Urls>
      <bt:ShortStrings>
${[['Marg.Brand', 'Marginalia'], ['Marg.Subtitle', 'Suggestion'], ['Marg.Spelling', 'Spelling'], ['Marg.Grammar', 'Grammar'], ['Marg.Clarity', 'Clarity'], ['Marg.Tone', 'Tone'], ['Marg.Science', 'Science style'], ['Marg.Stockphrase', 'Stock phrase']].map(x => str(...x)).join('\n')}
      </bt:ShortStrings>
      <bt:LongStrings>
${str('Marg.Start', 'Open the panel to check your writing.')}
      </bt:LongStrings>
    </Resources>
  </VersionOverrides>
</OfficeApp>
`;
}
